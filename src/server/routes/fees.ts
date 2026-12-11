import { Router } from 'express';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  academicSessions,
  classes,
  facultyAssignments,
  facultyProfiles,
  feePayments,
  feeReminders,
  feeStructures,
  notifications,
  parentProfiles,
  paymentReceipts,
  roles,
  schools,
  sections,
  studentEnrollments,
  studentFeeInvoices,
  studentParentLinks,
  students,
  users,
} from '../../db/schema.ts';
import { logAudit, requireAuth, requireRole, type AuthRequest } from '../../middleware/auth.ts';
import {
  buildFeeReminderEventKey,
  canApproveStudentPayment,
  canParentAccessStudent,
  classifyDueReminder,
  computeInvoiceTotals,
  formatInr,
  getTodayIsoDate,
  isValidPaymentProofImage,
  roundCurrency,
} from '../../lib/schoolLogic.ts';
import { generateOpaqueCode } from '../../lib/security.ts';

export const feesRouter = Router();
export const paymentsRouter = Router();

// Helper: find Admin user IDs + Class Teacher / Section Faculty user IDs for a student
async function getPaymentApproverUserIds(schoolId: number, studentId: number): Promise<{
  adminUserIds: number[];
  teacherUserIds: number[];
  sectionId: number | null;
}> {
  const [adminRoleRows, enrollRows] = await Promise.all([
    db.select().from(roles).where(eq(roles.name, 'admin')).limit(1),
    db
      .select()
      .from(studentEnrollments)
      .where(and(eq(studentEnrollments.schoolId, schoolId), eq(studentEnrollments.studentId, studentId)))
      .orderBy(desc(studentEnrollments.enrolledAt))
      .limit(1),
  ]);

  const adminRoleId = adminRoleRows[0]?.id;
  const adminUsers = adminRoleId
    ? await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.schoolId, schoolId), eq(users.roleId, adminRoleId), eq(users.isActive, true)))
    : [];

  const sectionId = enrollRows[0]?.sectionId ?? null;
  const teacherUserIdSet = new Set<number>();

  if (sectionId) {
    const [secRow] = await db.select().from(sections).where(eq(sections.id, sectionId)).limit(1);
    const assignRows = await db
      .select({ facultyId: facultyAssignments.facultyId })
      .from(facultyAssignments)
      .where(and(eq(facultyAssignments.schoolId, schoolId), eq(facultyAssignments.sectionId, sectionId)));

    const facultyIdSet = new Set<number>(assignRows.map((a) => a.facultyId));
    if (secRow?.headFacultyId) {
      facultyIdSet.add(secRow.headFacultyId);
    }

    if (facultyIdSet.size > 0) {
      const facProfiles = await db
        .select({ userId: facultyProfiles.userId })
        .from(facultyProfiles)
        .where(inArray(facultyProfiles.id, Array.from(facultyIdSet)));
      for (const fp of facProfiles) {
        teacherUserIdSet.add(fp.userId);
      }
    }
  }

  return {
    adminUserIds: adminUsers.map((u) => u.id),
    teacherUserIds: Array.from(teacherUserIdSet),
    sectionId,
  };
}

// --- SCHOOL PAYMENT ACCOUNT DETAILS (UPI + BANK — Readable by all authenticated roles, editable by Admin) ---
feesRouter.get('/payment-config', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [school] = await db.select().from(schools).where(eq(schools.id, req.auth!.schoolId)).limit(1);
    if (!school) {
      res.status(404).json({ error: 'School payment configuration not found.' });
      return;
    }
    res.json({
      paymentConfig: {
        upiId: school.upiId,
        upiPayeeName: school.upiPayeeName,
        bankName: school.bankName,
        bankAccountHolder: school.bankAccountHolder,
        bankAccountNumber: school.bankAccountNumber,
        bankIfscCode: school.bankIfscCode,
        bankBranch: school.bankBranch,
      },
    });
  } catch (error) {
    console.error('Get payment config failed:', error);
    res.status(500).json({ error: 'Unable to load school UPI & bank details.' });
  }
});

const updatePaymentConfigSchema = z.object({
  upiId: z.string().trim().min(3).max(100),
  upiPayeeName: z.string().trim().min(2).max(120),
  bankName: z.string().trim().min(2).max(120),
  bankAccountHolder: z.string().trim().min(2).max(150),
  bankAccountNumber: z.string().trim().min(4).max(40),
  bankIfscCode: z.string().trim().min(4).max(24),
  bankBranch: z.string().trim().min(2).max(120),
});

feesRouter.put('/payment-config', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const parsed = updatePaymentConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please fill in valid UPI ID and bank account details.' });
      return;
    }
    const [updated] = await db
      .update(schools)
      .set({
        ...parsed.data,
        updatedAt: new Date(),
      })
      .where(eq(schools.id, req.auth!.schoolId))
      .returning();

    await logAudit(
      req,
      'PAYMENT_ACCOUNT_UPDATED',
      'school',
      String(updated.id),
      `Updated school UPI ID (${updated.upiId}) and bank details (${updated.bankName}).`,
    );

    res.json({
      paymentConfig: {
        upiId: updated.upiId,
        upiPayeeName: updated.upiPayeeName,
        bankName: updated.bankName,
        bankAccountHolder: updated.bankAccountHolder,
        bankAccountNumber: updated.bankAccountNumber,
        bankIfscCode: updated.bankIfscCode,
        bankBranch: updated.bankBranch,
      },
    });
  } catch (error) {
    console.error('Update payment config failed:', error);
    res.status(500).json({ error: 'Could not update UPI & bank details.' });
  }
});

// --- FEE STRUCTURES ---
feesRouter.get('/structures', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = req.auth!.schoolId;
    const [structures, allClasses] = await Promise.all([
      db.select().from(feeStructures).where(eq(feeStructures.schoolId, schoolId)),
      db.select().from(classes).where(eq(classes.schoolId, schoolId)),
    ]);
    const classMap = new Map(allClasses.map((c) => [c.id, c.name]));
    res.json({
      structures: structures.map((s) => ({
        ...s,
        className: s.classId ? classMap.get(s.classId) ?? 'Class' : 'All Classes',
      })),
    });
  } catch (error) {
    console.error('Get fee structures failed:', error);
    res.status(500).json({ error: 'Unable to load fee structures.' });
  }
});

const createStructureSchema = z.object({
  name: z.string().trim().min(2).max(100),
  category: z.enum(['monthly', 'admission', 'examination', 'transport', 'other', 'custom']),
  classId: z.number().int().positive().nullable().optional(),
  amount: z.number().positive(),
  frequency: z.enum(['monthly', 'quarterly', 'one_time', 'annual']),
  lateFeeAmount: z.number().min(0).optional(),
  dueDayOfMonth: z.number().int().min(1).max(28).optional(),
});

feesRouter.post('/structures', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const parsed = createStructureSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide valid fee structure details.' });
      return;
    }

    const schoolId = req.auth!.schoolId;
    const [session] = await db
      .select()
      .from(academicSessions)
      .where(and(eq(academicSessions.schoolId, schoolId), eq(academicSessions.isCurrent, true)))
      .limit(1);

    const [created] = await db
      .insert(feeStructures)
      .values({
        schoolId,
        academicSessionId: session.id,
        classId: parsed.data.classId ?? null,
        name: parsed.data.name,
        category: parsed.data.category,
        amount: parsed.data.amount.toFixed(2),
        frequency: parsed.data.frequency,
        lateFeeAmount: (parsed.data.lateFeeAmount ?? 0).toFixed(2),
        dueDayOfMonth: parsed.data.dueDayOfMonth ?? 10,
      })
      .returning();

    await logAudit(req, 'FEE_STRUCTURE_CREATED', 'fee_structure', String(created.id), `Created fee structure ${created.name} (${formatInr(created.amount)}).`);
    res.status(201).json({ structure: created });
  } catch (error) {
    console.error('Create fee structure failed:', error);
    res.status(500).json({ error: 'Could not create fee structure.' });
  }
});

feesRouter.put('/structures/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const parsed = createStructureSchema.safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid fee structure details.' });
      return;
    }
    const [updated] = await db
      .update(feeStructures)
      .set({
        name: parsed.data.name,
        category: parsed.data.category,
        classId: parsed.data.classId ?? null,
        amount: parsed.data.amount.toFixed(2),
        frequency: parsed.data.frequency,
        lateFeeAmount: (parsed.data.lateFeeAmount ?? 0).toFixed(2),
        dueDayOfMonth: parsed.data.dueDayOfMonth ?? 10,
      })
      .where(and(eq(feeStructures.id, id), eq(feeStructures.schoolId, req.auth!.schoolId)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Fee structure not found.' });
      return;
    }
    await logAudit(req, 'FEE_STRUCTURE_UPDATED', 'fee_structure', String(id), `Updated fee structure ${updated.name}.`);
    res.json({ structure: updated });
  } catch (error) {
    console.error('Update fee structure failed:', error);
    res.status(500).json({ error: 'Could not update fee structure.' });
  }
});

feesRouter.delete('/structures/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid fee structure ID.' });
      return;
    }
    await db
      .update(studentFeeInvoices)
      .set({ feeStructureId: null })
      .where(and(eq(studentFeeInvoices.feeStructureId, id), eq(studentFeeInvoices.schoolId, req.auth!.schoolId)));
    const [deleted] = await db
      .delete(feeStructures)
      .where(and(eq(feeStructures.id, id), eq(feeStructures.schoolId, req.auth!.schoolId)))
      .returning();
    if (!deleted) {
      res.status(404).json({ error: 'Fee structure not found.' });
      return;
    }
    await logAudit(req, 'FEE_STRUCTURE_DELETED', 'fee_structure', String(id), `Deleted fee structure ${deleted.name}.`);
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete fee structure failed:', error);
    res.status(500).json({ error: 'Could not delete fee structure.' });
  }
});

// --- STUDENT FEE INVOICES ---
feesRouter.get('/invoices', requireAuth, requireRole('admin', 'parent'), async (req: AuthRequest, res) => {
  try {
    const schoolId = req.auth!.schoolId;
    const studentIdFilter = req.query.studentId ? Number(req.query.studentId) : null;

    if (
      studentIdFilter &&
      req.auth!.role === 'parent' &&
      !canParentAccessStudent('parent', req.auth!.linkedStudentIds, studentIdFilter)
    ) {
      res.status(403).json({ error: 'Forbidden: You can only view fee records for your linked children.' });
      return;
    }

    const [allInvoices, allStudents, allEnrollments, allClasses, allSections, allPayments, allReceipts] =
      await Promise.all([
        db
          .select()
          .from(studentFeeInvoices)
          .where(eq(studentFeeInvoices.schoolId, schoolId))
          .orderBy(desc(studentFeeInvoices.dueDate)),
        db.select().from(students).where(eq(students.schoolId, schoolId)),
        db.select().from(studentEnrollments).where(eq(studentEnrollments.schoolId, schoolId)),
        db.select().from(classes).where(eq(classes.schoolId, schoolId)),
        db.select().from(sections).where(eq(sections.schoolId, schoolId)),
        db.select().from(feePayments).where(eq(feePayments.schoolId, schoolId)).orderBy(desc(feePayments.paidAt)),
        db.select().from(paymentReceipts).where(eq(paymentReceipts.schoolId, schoolId)),
      ]);

    const studentMap = new Map(allStudents.map((s) => [s.id, s]));
    const enrollMap = new Map(allEnrollments.map((e) => [e.studentId, e]));
    const classMap = new Map(allClasses.map((c) => [c.id, c.name]));
    const secMap = new Map(allSections.map((s) => [s.id, s.name]));
    const receiptByPayment = new Map(allReceipts.map((r) => [r.paymentId, r]));

    const filteredInvoices = allInvoices.filter((inv) => {
      if (req.auth!.role === 'parent' && !req.auth!.linkedStudentIds.includes(inv.studentId)) return false;
      if (studentIdFilter && inv.studentId !== studentIdFilter) return false;
      return true;
    });

    const enrichedInvoices = filteredInvoices.map((inv) => {
      const st = studentMap.get(inv.studentId);
      const enroll = enrollMap.get(inv.studentId);
      const invPayments = allPayments
        .filter((p) => p.invoiceId === inv.id)
        .map((p) => ({
          ...p,
          receiptNumber: receiptByPayment.get(p.id)?.receiptNumber ?? null,
        }));
      return {
        ...inv,
        studentName: st?.fullName ?? 'Student',
        studentCode: st?.studentCode ?? '',
        className: enroll ? classMap.get(enroll.classId) ?? '' : '',
        sectionName: enroll ? secMap.get(enroll.sectionId) ?? '' : '',
        payments: invPayments,
      };
    });

    const summary = {
      totalBilled: roundCurrency(enrichedInvoices.reduce((s, i) => s + Number(i.totalAmount), 0)),
      totalPaid: roundCurrency(enrichedInvoices.reduce((s, i) => s + Number(i.paidAmount), 0)),
      totalPending: roundCurrency(enrichedInvoices.reduce((s, i) => s + Number(i.pendingAmount), 0)),
      overdueCount: enrichedInvoices.filter((i) => i.status === 'overdue').length,
    };

    res.json({ invoices: enrichedInvoices, summary });
  } catch (error) {
    console.error('Get invoices failed:', error);
    res.status(500).json({ error: 'Unable to fetch fee invoices.' });
  }
});

const createInvoiceSchema = z.object({
  studentId: z.number().int().positive(),
  title: z.string().trim().min(2).max(120),
  category: z.enum(['monthly', 'admission', 'examination', 'transport', 'other', 'custom']),
  baseAmount: z.number().positive(),
  discountAmount: z.number().min(0).optional(),
  lateFeeAmount: z.number().min(0).optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  feeStructureId: z.number().int().positive().nullable().optional(),
});

feesRouter.post('/invoices', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const parsed = createInvoiceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid invoice details.' });
      return;
    }

    const schoolId = req.auth!.schoolId;
    const today = getTodayIsoDate();
    const [session] = await db
      .select()
      .from(academicSessions)
      .where(and(eq(academicSessions.schoolId, schoolId), eq(academicSessions.isCurrent, true)))
      .limit(1);

    const calc = computeInvoiceTotals(
      parsed.data.baseAmount,
      parsed.data.discountAmount ?? 0,
      parsed.data.lateFeeAmount ?? 0,
      0,
      parsed.data.dueDate,
      today,
    );

    const invoiceNumber = generateOpaqueCode('INV-2026');
    const [created] = await db
      .insert(studentFeeInvoices)
      .values({
        schoolId,
        academicSessionId: session.id,
        studentId: parsed.data.studentId,
        feeStructureId: parsed.data.feeStructureId ?? null,
        invoiceNumber,
        title: parsed.data.title,
        category: parsed.data.category,
        billingMonth: parsed.data.dueDate.slice(0, 7),
        baseAmount: parsed.data.baseAmount.toFixed(2),
        discountAmount: (parsed.data.discountAmount ?? 0).toFixed(2),
        lateFeeAmount: (parsed.data.lateFeeAmount ?? 0).toFixed(2),
        totalAmount: calc.totalAmount.toFixed(2),
        paidAmount: '0.00',
        pendingAmount: calc.pendingAmount.toFixed(2),
        dueDate: parsed.data.dueDate,
        status: calc.status,
      })
      .returning();

    await logAudit(
      req,
      'FEE_INVOICE_CREATED',
      'student_fee_invoice',
      invoiceNumber,
      `Generated invoice ${invoiceNumber} (${formatInr(calc.totalAmount)}) due ${parsed.data.dueDate}.`,
    );

    res.status(201).json({ invoice: created });
  } catch (error) {
    console.error('Create invoice failed:', error);
    res.status(500).json({ error: 'Could not generate fee invoice.' });
  }
});

const updateInvoiceSchema = z.object({
  title: z.string().trim().min(2).max(120),
  category: z.enum(['monthly', 'admission', 'examination', 'transport', 'other', 'custom']),
  baseAmount: z.number().positive(),
  discountAmount: z.number().min(0).optional(),
  lateFeeAmount: z.number().min(0).optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

feesRouter.put('/invoices/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const parsed = updateInvoiceSchema.safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Provide valid invoice fields.' });
      return;
    }

    const schoolId = req.auth!.schoolId;
    const [existing] = await db
      .select()
      .from(studentFeeInvoices)
      .where(and(eq(studentFeeInvoices.id, id), eq(studentFeeInvoices.schoolId, schoolId)))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }

    const calc = computeInvoiceTotals(
      parsed.data.baseAmount,
      parsed.data.discountAmount ?? 0,
      parsed.data.lateFeeAmount ?? 0,
      Number(existing.paidAmount),
      parsed.data.dueDate,
      getTodayIsoDate(),
    );

    const [updated] = await db
      .update(studentFeeInvoices)
      .set({
        title: parsed.data.title,
        category: parsed.data.category,
        baseAmount: parsed.data.baseAmount.toFixed(2),
        discountAmount: (parsed.data.discountAmount ?? 0).toFixed(2),
        lateFeeAmount: (parsed.data.lateFeeAmount ?? 0).toFixed(2),
        totalAmount: calc.totalAmount.toFixed(2),
        pendingAmount: calc.pendingAmount.toFixed(2),
        dueDate: parsed.data.dueDate,
        billingMonth: parsed.data.dueDate.slice(0, 7),
        status: calc.status,
        updatedAt: new Date(),
      })
      .where(and(eq(studentFeeInvoices.id, id), eq(studentFeeInvoices.schoolId, schoolId)))
      .returning();

    await logAudit(req, 'FEE_INVOICE_UPDATED', 'student_fee_invoice', updated.invoiceNumber, `Updated invoice ${updated.invoiceNumber}.`);
    res.json({ invoice: updated });
  } catch (error) {
    console.error('Update invoice failed:', error);
    res.status(500).json({ error: 'Could not update invoice.' });
  }
});

feesRouter.delete('/invoices/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid invoice ID.' });
      return;
    }

    const schoolId = req.auth!.schoolId;
    const [existing] = await db
      .select()
      .from(studentFeeInvoices)
      .where(and(eq(studentFeeInvoices.id, id), eq(studentFeeInvoices.schoolId, schoolId)))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }

    await db.transaction(async (tx) => {
      const invPayments = await tx
        .select({ id: feePayments.id })
        .from(feePayments)
        .where(eq(feePayments.invoiceId, id));
      const payIds = invPayments.map((p) => p.id);
      if (payIds.length > 0) {
        await tx.delete(paymentReceipts).where(inArray(paymentReceipts.paymentId, payIds));
        await tx.delete(feePayments).where(inArray(feePayments.id, payIds));
      }
      await tx.delete(feeReminders).where(eq(feeReminders.invoiceId, id));
      await tx.delete(studentFeeInvoices).where(and(eq(studentFeeInvoices.id, id), eq(studentFeeInvoices.schoolId, schoolId)));
    });

    await logAudit(req, 'FEE_INVOICE_DELETED', 'student_fee_invoice', existing.invoiceNumber, `Deleted invoice ${existing.invoiceNumber}.`);
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete invoice failed:', error);
    res.status(500).json({ error: 'Could not delete invoice.' });
  }
});

// --- AUTOMATIC FEE REMINDER ENGINE (IN-APP ONLY, DEDUPLICATED) ---
feesRouter.get('/reminders', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const schoolId = req.auth!.schoolId;
    const [reminders, allInvoices, allParents, allStudents] = await Promise.all([
      db
        .select()
        .from(feeReminders)
        .where(eq(feeReminders.schoolId, schoolId))
        .orderBy(desc(feeReminders.sentAt))
        .limit(50),
      db.select().from(studentFeeInvoices).where(eq(studentFeeInvoices.schoolId, schoolId)),
      db.select().from(parentProfiles).where(eq(parentProfiles.schoolId, schoolId)),
      db.select().from(students).where(eq(students.schoolId, schoolId)),
    ]);

    const invMap = new Map(allInvoices.map((i) => [i.id, i]));
    const parentMap = new Map(allParents.map((p) => [p.id, p]));
    const studentMap = new Map(allStudents.map((s) => [s.id, s]));

    res.json({
      reminders: reminders.map((r) => {
        const inv = invMap.get(r.invoiceId);
        const st = inv ? studentMap.get(inv.studentId) : null;
        return {
          ...r,
          invoiceNumber: inv?.invoiceNumber ?? '',
          invoiceTitle: inv?.title ?? '',
          studentName: st?.fullName ?? '',
          parentName: parentMap.get(r.parentId)?.fullName ?? '',
        };
      }),
    });
  } catch (error) {
    console.error('Get fee reminders failed:', error);
    res.status(500).json({ error: 'Unable to fetch fee reminder logs.' });
  }
});

feesRouter.post('/reminders/run', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const schoolId = req.auth!.schoolId;
    const today = getTodayIsoDate();

    const [unpaidInvoices, existingReminders, allLinks, allParents, allStudents] = await Promise.all([
      db.select().from(studentFeeInvoices).where(eq(studentFeeInvoices.schoolId, schoolId)),
      db.select({ eventKey: feeReminders.eventKey }).from(feeReminders).where(eq(feeReminders.schoolId, schoolId)),
      db.select().from(studentParentLinks),
      db.select().from(parentProfiles).where(eq(parentProfiles.schoolId, schoolId)),
      db.select().from(students).where(eq(students.schoolId, schoolId)),
    ]);

    const sentKeySet = new Set(existingReminders.map((r) => r.eventKey));
    const parentMap = new Map(allParents.map((p) => [p.id, p]));
    const studentMap = new Map(allStudents.map((s) => [s.id, s]));

    let dispatched = 0;
    let skippedDuplicates = 0;

    for (const inv of unpaidInvoices) {
      const pending = Number(inv.pendingAmount);
      const reminderType = classifyDueReminder(inv.dueDate, today, pending);
      if (!reminderType) continue;

      const eventKey = buildFeeReminderEventKey(inv.id, reminderType, inv.dueDate);
      if (sentKeySet.has(eventKey)) {
        skippedDuplicates++;
        continue;
      }

      const links = allLinks.filter((l) => l.studentId === inv.studentId);
      const primaryLink = links.find((l) => l.isPrimary) ?? links[0];
      if (!primaryLink) continue;
      const parent = parentMap.get(primaryLink.parentId);
      if (!parent) continue;

      const stName = studentMap.get(inv.studentId)?.fullName ?? 'Student';

      await db.insert(feeReminders).values({
        schoolId,
        invoiceId: inv.id,
        parentId: parent.id,
        reminderType,
        eventKey,
        outstandingAmount: pending.toFixed(2),
        dueDate: inv.dueDate,
        channel: 'in_app_only',
      });

      const isOverdue = reminderType.startsWith('overdue');
      await db.insert(notifications).values({
        schoolId,
        recipientUserId: parent.userId,
        studentId: inv.studentId,
        type: isOverdue ? 'fee_overdue' : 'fee_due',
        title: isOverdue
          ? `Overdue Fee Reminder — ${stName} (${inv.invoiceNumber})`
          : `Fee Payment Due — ${stName} (${inv.invoiceNumber})`,
        body: `Outstanding balance of ${formatInr(pending)} for ${inv.title} was due on ${inv.dueDate}. Pay in 1 click via UPI inside the Parents App.`,
      });

      sentKeySet.add(eventKey);
      dispatched++;
    }

    await logAudit(
      req,
      'FEE_REMINDERS_DISPATCHED',
      'fee_reminder',
      today,
      `In-app fee reminder engine sent ${dispatched} parent notifications (${skippedDuplicates} duplicates prevented).`,
    );

    res.json({
      dispatched,
      skippedDuplicates,
      message:
        dispatched > 0
          ? `Sent ${dispatched} in-app fee reminder(s) to parents (${skippedDuplicates} duplicates skipped).`
          : `All due invoices already have in-app reminders (${skippedDuplicates} duplicates prevented).`,
    });
  } catch (error) {
    console.error('Run fee reminders failed:', error);
    res.status(500).json({ error: 'Automatic fee reminder run failed.' });
  }
});

// --- PAYMENTS, 1-CLICK UPI SUBMISSIONS, ADMIN/CLASS TEACHER APPROVALS & RECEIPTS ---
paymentsRouter.get('/pending', requireAuth, requireRole('admin', 'faculty'), async (req: AuthRequest, res) => {
  try {
    const schoolId = req.auth!.schoolId;
    const [allPayments, allInvoices, allStudents, allEnrollments, allClasses, allSections, allUsers, allReceipts] =
      await Promise.all([
        db.select().from(feePayments).where(eq(feePayments.schoolId, schoolId)).orderBy(desc(feePayments.paidAt)),
        db.select().from(studentFeeInvoices).where(eq(studentFeeInvoices.schoolId, schoolId)),
        db.select().from(students).where(eq(students.schoolId, schoolId)),
        db.select().from(studentEnrollments).where(eq(studentEnrollments.schoolId, schoolId)),
        db.select().from(classes).where(eq(classes.schoolId, schoolId)),
        db.select().from(sections).where(eq(sections.schoolId, schoolId)),
        db.select({ id: users.id, fullName: users.fullName }).from(users).where(eq(users.schoolId, schoolId)),
        db.select().from(paymentReceipts).where(eq(paymentReceipts.schoolId, schoolId)),
      ]);

    const invMap = new Map(allInvoices.map((i) => [i.id, i]));
    const stMap = new Map(allStudents.map((s) => [s.id, s]));
    const enrollMap = new Map(allEnrollments.map((e) => [e.studentId, e]));
    const clsMap = new Map(allClasses.map((c) => [c.id, c.name]));
    const secMap = new Map(allSections.map((s) => [s.id, s.name]));
    const userMap = new Map(allUsers.map((u) => [u.id, u.fullName]));
    const receiptByPayment = new Map(allReceipts.map((r) => [r.paymentId, r.receiptNumber]));

    const visible = allPayments.filter((p) => {
      if (req.auth!.role === 'admin') return true;
      const enroll = enrollMap.get(p.studentId);
      return canApproveStudentPayment('faculty', req.auth!.assignedSectionIds, enroll?.sectionId ?? null);
    });

    const mapped = visible.map((p) => {
      const inv = invMap.get(p.invoiceId);
      const st = stMap.get(p.studentId);
      const enroll = enrollMap.get(p.studentId);
      return {
        id: p.id,
        invoiceId: p.invoiceId,
        invoiceNumber: inv?.invoiceNumber ?? '',
        invoiceTitle: inv?.title ?? 'Fee Payment',
        studentId: p.studentId,
        studentName: st?.fullName ?? 'Student',
        studentCode: st?.studentCode ?? '',
        className: enroll ? clsMap.get(enroll.classId) ?? '' : '',
        sectionName: enroll ? secMap.get(enroll.sectionId) ?? '' : '',
        amount: p.amount,
        paymentMethod: p.paymentMethod,
        upiApp: p.upiApp,
        upiIdUsed: p.upiIdUsed,
        proofScreenshotUrl: p.proofScreenshotUrl ?? null,
        transactionRef: p.transactionRef,
        gatewayStatus: p.gatewayStatus,
        paidAt: p.paidAt,
        submittedByName: userMap.get(p.recordedByUserId) ?? 'Parent',
        approvedByName: p.approvedByUserId ? userMap.get(p.approvedByUserId) ?? null : null,
        approvedByRole: p.approvedByRole,
        approvedAt: p.approvedAt,
        rejectionReason: p.rejectionReason,
        receiptNumber: receiptByPayment.get(p.id) ?? null,
        notes: p.notes,
      };
    });

    res.json({
      pendingPayments: mapped.filter((m) => m.gatewayStatus === 'pending_approval'),
      recentPayments: mapped.slice(0, 30),
    });
  } catch (error) {
    console.error('Fetch pending payments failed:', error);
    res.status(500).json({ error: 'Unable to load payment approval queue.' });
  }
});

const createPaymentSchema = z.object({
  invoiceId: z.number().int().positive(),
  amount: z.number().positive(),
  paymentMethod: z.enum(['card', 'upi', 'bank_transfer', 'cash', 'cheque']),
  upiApp: z.string().trim().max(40).optional(),
  transactionRef: z.string().trim().min(4).max(60).optional(),
  proofScreenshotUrl: z.string().min(30).max(2_000_000).optional(),
  notes: z.string().max(200).optional(),
});

paymentsRouter.post('/', requireAuth, requireRole('admin', 'parent'), async (req: AuthRequest, res) => {
  try {
    const parsed = createPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid invoice, positive amount, and payment method.' });
      return;
    }

    const schoolId = req.auth!.schoolId;
    const [[invoice], [school]] = await Promise.all([
      db
        .select()
        .from(studentFeeInvoices)
        .where(and(eq(studentFeeInvoices.id, parsed.data.invoiceId), eq(studentFeeInvoices.schoolId, schoolId)))
        .limit(1),
      db.select().from(schools).where(eq(schools.id, schoolId)).limit(1),
    ]);

    if (!invoice) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }

    if (
      req.auth!.role === 'parent' &&
      ((parsed.data.paymentMethod === 'upi' && !school?.upiId.trim()) ||
        (parsed.data.paymentMethod === 'bank_transfer' &&
          (!school?.bankName.trim() || !school.bankAccountNumber.trim() || !school.bankIfscCode.trim())))
    ) {
      res.status(409).json({ error: 'Payment details have not been configured by the administrator yet.' });
      return;
    }

    if (
      req.auth!.role === 'parent' &&
      !canParentAccessStudent('parent', req.auth!.linkedStudentIds, invoice.studentId)
    ) {
      res.status(403).json({ error: 'Forbidden: You can only pay invoices for your linked children.' });
      return;
    }

    const currentPending = Number(invoice.pendingAmount);
    if (currentPending <= 0) {
      res.status(409).json({ error: 'This invoice is already paid in full.' });
      return;
    }

    const payAmount = roundCurrency(parsed.data.amount);
    if (payAmount > currentPending + 0.001) {
      res.status(400).json({ error: `Payment exceeds pending balance of ${formatInr(currentPending)}.` });
      return;
    }

    const [st] = await db.select().from(students).where(eq(students.id, invoice.studentId)).limit(1);
    const txRef = parsed.data.transactionRef || generateOpaqueCode(parsed.data.paymentMethod === 'upi' ? 'UPI-UTR' : 'TXN');

    // PARENT UPI / BANK PAYMENT -> Requires Payment Screenshot + UTR No., enters Faculty / Class Teacher Verification Queue!
    if (req.auth!.role === 'parent') {
      const cleanedUtr = parsed.data.transactionRef?.trim() || '';
      if (cleanedUtr.length < 6) {
        res.status(400).json({
          error: 'Please enter the UTR / Transaction Reference Number (at least 6 characters).',
        });
        return;
      }
      if (!parsed.data.proofScreenshotUrl || !isValidPaymentProofImage(parsed.data.proofScreenshotUrl)) {
        res.status(400).json({
          error: 'Please upload a valid payment screenshot image (PNG, JPG, or WebP) before submitting.',
        });
        return;
      }

      const [payment] = await db
        .insert(feePayments)
        .values({
          schoolId,
          invoiceId: invoice.id,
          studentId: invoice.studentId,
          amount: payAmount.toFixed(2),
          paymentMethod: parsed.data.paymentMethod,
          transactionRef: cleanedUtr,
          gatewayStatus: 'pending_approval',
          upiApp: parsed.data.upiApp || (parsed.data.paymentMethod === 'upi' ? 'UPI 1-Click' : 'Bank Transfer'),
          upiIdUsed: school?.upiId ?? '',
          proofScreenshotUrl: parsed.data.proofScreenshotUrl.trim(),
          recordedByUserId: req.auth!.userId,
          notes:
            parsed.data.notes ||
            `Submitted by parent with screenshot & UTR ${cleanedUtr} — awaiting Faculty verification`,
        })
        .returning();

      // Send In-App Notifications to Student's Assigned Section Faculty / Class Teacher AND Admin
      const approvers = await getPaymentApproverUserIds(schoolId, invoice.studentId);
      const notifyIds = Array.from(new Set([...approvers.teacherUserIds, ...approvers.adminUserIds]));

      for (const uid of notifyIds) {
        await db.insert(notifications).values({
          schoolId,
          recipientUserId: uid,
          studentId: invoice.studentId,
          type: 'payment_pending_approval',
          title: `Verify Payment Proof & UTR — ${st?.fullName ?? 'Student'} (${formatInr(payAmount)})`,
          body: `${req.auth!.fullName} uploaded a payment screenshot with UTR ${cleanedUtr} (${formatInr(payAmount)}) for ${st?.fullName ?? 'Student'} (${invoice.invoiceNumber}). Verify screenshot & UTR to submit the official receipt.`,
        });
      }

      // Also record confirmation in Parent's own In-App Alerts
      await db.insert(notifications).values({
        schoolId,
        recipientUserId: req.auth!.userId,
        studentId: invoice.studentId,
        type: 'payment_submitted',
        title: `Payment Proof Uploaded — Pending Faculty Verification (UTR: ${cleanedUtr})`,
        body: `Your ${formatInr(payAmount)} ${payment.upiApp || 'UPI'} payment screenshot and UTR (${cleanedUtr}) for ${st?.fullName ?? 'Student'} have been sent to the Class Teacher for verification. Your official receipt will arrive here once verified.`,
      });

      await logAudit(
        req,
        'UPI_PAYMENT_SUBMITTED',
        'fee_payment',
        cleanedUtr,
        `Parent ${req.auth!.fullName} submitted ${formatInr(payAmount)} payment with screenshot & UTR ${cleanedUtr} for ${st?.fullName ?? 'Student'} (${invoice.invoiceNumber}).`,
      );

      res.status(201).json({
        payment,
        receipt: null,
        invoice,
        awaitingApproval: true,
        message: `Payment screenshot & UTR (${cleanedUtr}) sent to your Class Teacher for verification. Your receipt will arrive once approved!`,
      });
      return;
    }

    // ADMIN DIRECT RECORDING -> Verified immediately & issues receipt
    const newPaid = roundCurrency(Number(invoice.paidAmount) + payAmount);
    const recomputed = computeInvoiceTotals(
      Number(invoice.baseAmount),
      Number(invoice.discountAmount),
      Number(invoice.lateFeeAmount),
      newPaid,
      invoice.dueDate,
      getTodayIsoDate(),
    );
    const receiptNumber = generateOpaqueCode('RCPT-2026');

    const [payment] = await db
      .insert(feePayments)
      .values({
        schoolId,
        invoiceId: invoice.id,
        studentId: invoice.studentId,
        amount: payAmount.toFixed(2),
        paymentMethod: parsed.data.paymentMethod,
        transactionRef: txRef,
        gatewayStatus: 'verified',
        upiApp: parsed.data.upiApp || null,
        upiIdUsed: parsed.data.paymentMethod === 'upi' ? (school?.upiId ?? null) : null,
        recordedByUserId: req.auth!.userId,
        approvedByUserId: req.auth!.userId,
        approvedByRole: 'admin',
        approvedAt: new Date(),
        notes: parsed.data.notes || 'Recorded & verified by Admin',
      })
      .returning();

    const [receipt] = await db
      .insert(paymentReceipts)
      .values({
        schoolId,
        paymentId: payment.id,
        receiptNumber,
        studentId: invoice.studentId,
        amount: payAmount.toFixed(2),
      })
      .returning();

    const [updatedInvoice] = await db
      .update(studentFeeInvoices)
      .set({
        paidAmount: newPaid.toFixed(2),
        pendingAmount: recomputed.pendingAmount.toFixed(2),
        status: recomputed.status,
        updatedAt: new Date(),
      })
      .where(eq(studentFeeInvoices.id, invoice.id))
      .returning();

    // Notify linked parents in-app
    const links = await db
      .select()
      .from(studentParentLinks)
      .where(eq(studentParentLinks.studentId, invoice.studentId));
    const parentIds = links.map((l) => l.parentId);
    if (parentIds.length) {
      const parentRows = await db.select().from(parentProfiles).where(inArray(parentProfiles.id, parentIds));
      for (const p of parentRows) {
        await db.insert(notifications).values({
          schoolId,
          recipientUserId: p.userId,
          studentId: invoice.studentId,
          type: 'payment_success',
          title: `Payment Receipt ${receiptNumber} — ${st?.fullName ?? 'Student'}`,
          body: `Payment of ${formatInr(payAmount)} for ${invoice.title} (${invoice.invoiceNumber}) verified by Admin. Remaining balance: ${formatInr(recomputed.pendingAmount)}.`,
        });
      }
    }

    await logAudit(
      req,
      'FEE_PAYMENT_RECORDED',
      'fee_payment',
      receiptNumber,
      `Verified ${formatInr(payAmount)} payment for ${st?.fullName ?? 'Student'} (${invoice.invoiceNumber}, Receipt ${receiptNumber}).`,
    );

    res.status(201).json({
      payment,
      receipt,
      invoice: updatedInvoice,
      awaitingApproval: false,
    });
  } catch (error) {
    const pgCode =
      (error as { code?: string; cause?: { code?: string } })?.code ||
      (error as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === '23505') {
      res.status(409).json({
        error: 'This UTR / Transaction Reference Number has already been submitted. Please check your UTR number.',
      });
      return;
    }
    console.error('Record payment failed:', error);
    res.status(500).json({ error: 'Unable to submit payment.' });
  }
});

// --- APPROVE PENDING UPI PAYMENT (ADMIN OR STUDENT'S CLASS TEACHER) ---
paymentsRouter.post('/:id/approve', requireAuth, requireRole('admin', 'faculty'), async (req: AuthRequest, res) => {
  try {
    const paymentId = Number(req.params.id);
    const schoolId = req.auth!.schoolId;

    const [payment] = await db
      .select()
      .from(feePayments)
      .where(and(eq(feePayments.id, paymentId), eq(feePayments.schoolId, schoolId)))
      .limit(1);

    if (!payment) {
      res.status(404).json({ error: 'Payment record not found.' });
      return;
    }

    if (payment.gatewayStatus !== 'pending_approval') {
      res.status(409).json({ error: `This payment is already ${payment.gatewayStatus.replace('_', ' ')}.` });
      return;
    }

    // Strict section-level RBAC check for Faculty (must be assigned to student's section)
    const approvers = await getPaymentApproverUserIds(schoolId, payment.studentId);
    if (!canApproveStudentPayment(req.auth!.role, req.auth!.assignedSectionIds, approvers.sectionId)) {
      res.status(403).json({
        error: 'Forbidden: Only the School Admin or this student’s assigned Class Teacher can approve this payment.',
      });
      return;
    }

    const [[invoice], [st]] = await Promise.all([
      db.select().from(studentFeeInvoices).where(eq(studentFeeInvoices.id, payment.invoiceId)).limit(1),
      db.select().from(students).where(eq(students.id, payment.studentId)).limit(1),
    ]);

    if (!invoice) {
      res.status(404).json({ error: 'Associated invoice not found.' });
      return;
    }

    const payAmount = roundCurrency(Number(payment.amount));
    const currentPending = Number(invoice.pendingAmount);
    if (payAmount > currentPending + 0.001) {
      res.status(409).json({ error: `Invoice balance (${formatInr(currentPending)}) is lower than this payment.` });
      return;
    }

    const newPaid = roundCurrency(Number(invoice.paidAmount) + payAmount);
    const recomputed = computeInvoiceTotals(
      Number(invoice.baseAmount),
      Number(invoice.discountAmount),
      Number(invoice.lateFeeAmount),
      newPaid,
      invoice.dueDate,
      getTodayIsoDate(),
    );

    const receiptNumber = generateOpaqueCode('RCPT-2026');
    const approverTitle = req.auth!.role === 'admin' ? `Admin (${req.auth!.fullName})` : `Class Teacher (${req.auth!.fullName})`;

    const [updatedPayment] = await db
      .update(feePayments)
      .set({
        gatewayStatus: 'verified',
        approvedByUserId: req.auth!.userId,
        approvedByRole: req.auth!.role,
        approvedAt: new Date(),
        notes: `Approved by ${approverTitle}`,
      })
      .where(and(eq(feePayments.id, payment.id), eq(feePayments.gatewayStatus, 'pending_approval')))
      .returning();

    if (!updatedPayment) {
      res.status(409).json({ error: 'Payment was already processed by another approver.' });
      return;
    }

    const [receipt] = await db
      .insert(paymentReceipts)
      .values({
        schoolId,
        paymentId: payment.id,
        receiptNumber,
        studentId: payment.studentId,
        amount: payAmount.toFixed(2),
      })
      .returning();

    const [updatedInvoice] = await db
      .update(studentFeeInvoices)
      .set({
        paidAmount: newPaid.toFixed(2),
        pendingAmount: recomputed.pendingAmount.toFixed(2),
        status: recomputed.status,
        updatedAt: new Date(),
      })
      .where(eq(studentFeeInvoices.id, invoice.id))
      .returning();

    // In-App Notification to linked Parents with Receipt Number
    const links = await db
      .select()
      .from(studentParentLinks)
      .where(eq(studentParentLinks.studentId, payment.studentId));
    const parentIds = links.map((l) => l.parentId);
    if (parentIds.length) {
      const parentRows = await db.select().from(parentProfiles).where(inArray(parentProfiles.id, parentIds));
      for (const p of parentRows) {
        await db.insert(notifications).values({
          schoolId,
          recipientUserId: p.userId,
          studentId: payment.studentId,
          type: 'payment_success',
          title: `Receipt ${receiptNumber} Issued — Payment Verified`,
          body: `Your ${formatInr(payAmount)} payment (UTR: ${payment.transactionRef}) for ${st?.fullName ?? 'Student'} (${invoice.title}) has been verified by ${approverTitle}. Official Receipt ${receiptNumber} is ready. Remaining balance: ${formatInr(recomputed.pendingAmount)}.`,
        });
      }
    }

    // If approved by Class Teacher, notify Admin in-app as well so system stays synchronized
    if (req.auth!.role === 'faculty') {
      for (const adminUid of approvers.adminUserIds) {
        await db.insert(notifications).values({
          schoolId,
          recipientUserId: adminUid,
          studentId: payment.studentId,
          type: 'payment_approved',
          title: `Class Teacher Approved UPI Fee — ${st?.fullName ?? 'Student'}`,
          body: `${req.auth!.fullName} verified ${formatInr(payAmount)} (${payment.transactionRef}) and issued Receipt ${receiptNumber}.`,
        });
      }
    }

    await logAudit(
      req,
      'UPI_PAYMENT_APPROVED',
      'fee_payment',
      receiptNumber,
      `${approverTitle} approved ${formatInr(payAmount)} UPI payment (${payment.transactionRef}) for ${st?.fullName ?? 'Student'} and issued Receipt ${receiptNumber}.`,
    );

    res.json({
      payment: updatedPayment,
      receipt,
      invoice: updatedInvoice,
      message: `Payment approved! Receipt ${receiptNumber} issued and fee ledger updated.`,
    });
  } catch (error) {
    console.error('Approve payment failed:', error);
    res.status(500).json({ error: 'Unable to approve payment.' });
  }
});

// --- REJECT PENDING UPI PAYMENT (ADMIN OR STUDENT'S CLASS TEACHER) ---
const rejectPaymentSchema = z.object({
  reason: z.string().trim().min(3).max(200).optional(),
});

paymentsRouter.post('/:id/reject', requireAuth, requireRole('admin', 'faculty'), async (req: AuthRequest, res) => {
  try {
    const paymentId = Number(req.params.id);
    const schoolId = req.auth!.schoolId;
    const parsed = rejectPaymentSchema.safeParse(req.body ?? {});
    const reason = parsed.success && parsed.data.reason ? parsed.data.reason : 'UTR / UPI transaction not matched in bank statement.';

    const [payment] = await db
      .select()
      .from(feePayments)
      .where(and(eq(feePayments.id, paymentId), eq(feePayments.schoolId, schoolId)))
      .limit(1);

    if (!payment) {
      res.status(404).json({ error: 'Payment record not found.' });
      return;
    }

    if (payment.gatewayStatus !== 'pending_approval') {
      res.status(409).json({ error: `This payment is already ${payment.gatewayStatus.replace('_', ' ')}.` });
      return;
    }

    const approvers = await getPaymentApproverUserIds(schoolId, payment.studentId);
    if (!canApproveStudentPayment(req.auth!.role, req.auth!.assignedSectionIds, approvers.sectionId)) {
      res.status(403).json({ error: 'Forbidden: Only Admin or assigned Class Teacher can review this payment.' });
      return;
    }

    const [updated] = await db
      .update(feePayments)
      .set({
        gatewayStatus: 'rejected',
        approvedByUserId: req.auth!.userId,
        approvedByRole: req.auth!.role,
        approvedAt: new Date(),
        rejectionReason: reason,
      })
      .where(eq(feePayments.id, payment.id))
      .returning();

    const [st] = await db.select().from(students).where(eq(students.id, payment.studentId)).limit(1);
    const links = await db
      .select()
      .from(studentParentLinks)
      .where(eq(studentParentLinks.studentId, payment.studentId));
    const parentIds = links.map((l) => l.parentId);
    if (parentIds.length) {
      const parentRows = await db.select().from(parentProfiles).where(inArray(parentProfiles.id, parentIds));
      for (const p of parentRows) {
        await db.insert(notifications).values({
          schoolId,
          recipientUserId: p.userId,
          studentId: payment.studentId,
          type: 'payment_rejected',
          title: `UPI Payment Needs Verification — ${st?.fullName ?? 'Student'}`,
          body: `Payment of ${formatInr(payment.amount)} (${payment.transactionRef}) was not approved by ${req.auth!.fullName}. Reason: ${reason}`,
        });
      }
    }

    await logAudit(
      req,
      'UPI_PAYMENT_REJECTED',
      'fee_payment',
      payment.transactionRef,
      `${req.auth!.fullName} rejected ${formatInr(payment.amount)} UPI submission (${payment.transactionRef}): ${reason}`,
    );

    res.json({ payment: updated, message: 'Payment submission rejected and parent notified in-app.' });
  } catch (error) {
    console.error('Reject payment failed:', error);
    res.status(500).json({ error: 'Unable to reject payment.' });
  }
});

paymentsRouter.get('/receipts/:receiptNumber', requireAuth, requireRole('admin', 'faculty', 'parent'), async (req: AuthRequest, res) => {
  try {
    const receiptNumber = String(req.params.receiptNumber);
    const [receipt] = await db
      .select()
      .from(paymentReceipts)
      .where(and(eq(paymentReceipts.receiptNumber, receiptNumber), eq(paymentReceipts.schoolId, req.auth!.schoolId)))
      .limit(1);

    if (!receipt) {
      res.status(404).json({ error: 'Receipt not found.' });
      return;
    }

    if (
      req.auth!.role === 'parent' &&
      !canParentAccessStudent('parent', req.auth!.linkedStudentIds, receipt.studentId)
    ) {
      res.status(403).json({ error: 'Forbidden receipt access.' });
      return;
    }

    if (req.auth!.role === 'faculty') {
      const approvers = await getPaymentApproverUserIds(req.auth!.schoolId, receipt.studentId);
      if (!canApproveStudentPayment('faculty', req.auth!.assignedSectionIds, approvers.sectionId)) {
        res.status(403).json({ error: 'Forbidden: Receipt belongs to a student outside your assigned sections.' });
        return;
      }
    }

    const [[payment], [student], [school]] = await Promise.all([
      db.select().from(feePayments).where(eq(feePayments.id, receipt.paymentId)).limit(1),
      db.select().from(students).where(eq(students.id, receipt.studentId)).limit(1),
      db.select().from(schools).where(eq(schools.id, receipt.schoolId)).limit(1),
    ]);

    const [[invoice], [approver]] = await Promise.all([
      payment
        ? db.select().from(studentFeeInvoices).where(eq(studentFeeInvoices.id, payment.invoiceId)).limit(1)
        : Promise.resolve([undefined]),
      payment?.approvedByUserId
        ? db
            .select({ fullName: users.fullName })
            .from(users)
            .where(eq(users.id, payment.approvedByUserId))
            .limit(1)
        : Promise.resolve([undefined]),
    ]);

    res.json({
      receipt,
      payment: payment
        ? {
            ...payment,
            approvedByName: approver?.fullName ?? null,
          }
        : null,
      invoice,
      student,
      school,
    });
  } catch (error) {
    console.error('Fetch receipt failed:', error);
    res.status(500).json({ error: 'Unable to load payment receipt.' });
  }
});
