import { Router } from 'express';
import { and, desc, eq, inArray, ne, or } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  academicSessions,
  announcements,
  auditLogs,
  classes,
  examinationMarks,
  examinations,
  examinationSubjects,
  facultyAssignments,
  facultyAttendance,
  facultyProfiles,
  feePayments,
  feeReminders,
  feeStructures,
  homework,
  leaveRequests,
  notifications,
  parentProfiles,
  paymentReceipts,
  profileChangeRequests,
  reportCards,
  roles,
  schools,
  sections,
  studentAttendance,
  studentEnrollments,
  studentFeeInvoices,
  studentParentLinks,
  students,
  subjects,
  timetables,
  users,
} from '../../db/schema.ts';
import { logAudit, requireAuth, requireRole, type AuthRequest } from '../../middleware/auth.ts';
import {
  canFacultyAccessSection,
  canParentAccessStudent,
  computeAttendanceSummary,
  getTodayIsoDate,
  isValidDeleteAllConfirmation,
  type AttendanceStatus,
} from '../../lib/schoolLogic.ts';
import { generateOpaqueCode, hashPassword } from '../../lib/security.ts';
import { isValidStudentPhotoUrl } from '../../lib/idCardLogic.ts';
import {
  createAcademicSessionSchema,
  updateIdCardConfigSchema,
  updateSchoolSchema,
} from '../schemas/school.ts';

export const adminRouter = Router();
export const classesRouter = Router();
export const sectionsRouter = Router();
export const studentsRouter = Router();
export const facultyRouter = Router();

// --- ADMIN DASHBOARD & SCHOOL CONFIG ---
adminRouter.get('/dashboard', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const schoolId = req.auth!.schoolId;
    const today = getTodayIsoDate();

    const [
      allStudents,
      allFaculty,
      allClasses,
      allSections,
      todayStudentAtt,
      allStudentAtt,
      todayFacultyAtt,
      allInvoices,
      allPayments,
      recentAudits,
      pendingLeaves,
      pendingProfileReqs,
    ] = await Promise.all([
      db.select().from(students).where(eq(students.schoolId, schoolId)),
      db.select().from(facultyProfiles).where(eq(facultyProfiles.schoolId, schoolId)),
      db.select().from(classes).where(eq(classes.schoolId, schoolId)),
      db.select().from(sections).where(eq(sections.schoolId, schoolId)),
      db
        .select()
        .from(studentAttendance)
        .where(and(eq(studentAttendance.schoolId, schoolId), eq(studentAttendance.attendanceDate, today))),
      db.select().from(studentAttendance).where(eq(studentAttendance.schoolId, schoolId)),
      db
        .select()
        .from(facultyAttendance)
        .where(and(eq(facultyAttendance.schoolId, schoolId), eq(facultyAttendance.attendanceDate, today))),
      db.select().from(studentFeeInvoices).where(eq(studentFeeInvoices.schoolId, schoolId)),
      db.select().from(feePayments).where(eq(feePayments.schoolId, schoolId)),
      db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.schoolId, schoolId))
        .orderBy(desc(auditLogs.createdAt))
        .limit(12),
      db
        .select()
        .from(leaveRequests)
        .where(and(eq(leaveRequests.schoolId, schoolId), eq(leaveRequests.status, 'pending'))),
      db
        .select({ id: profileChangeRequests.id })
        .from(profileChangeRequests)
        .where(and(eq(profileChangeRequests.schoolId, schoolId), eq(profileChangeRequests.status, 'pending'))),
    ]);

    const presentToday = todayStudentAtt.filter((a) => a.status === 'present').length;
    const absentToday = todayStudentAtt.filter((a) => a.status === 'absent').length;
    const leaveToday = todayStudentAtt.filter((a) => a.status === 'leave').length;
    const facultyPresentToday = todayFacultyAtt.filter((a) => a.status === 'present' || a.status === 'late').length;

    const verifiedPayments = allPayments.filter((p) => p.gatewayStatus === 'verified');
    const pendingApprovalPayments = allPayments.filter((p) => p.gatewayStatus === 'pending_approval');
    const totalFeeCollected = verifiedPayments.reduce((sum, p) => sum + Number(p.amount), 0);
    const pendingApprovalAmount = pendingApprovalPayments.reduce((sum, p) => sum + Number(p.amount), 0);
    const pendingFees = allInvoices.reduce((sum, inv) => sum + Number(inv.pendingAmount), 0);
    const overdueCount = allInvoices.filter((inv) => inv.status === 'overdue').length;

    // 7-day attendance trend chart series
    const dateMap = new Map<string, { date: string; present: number; absent: number; leave: number }>();
    for (const row of allStudentAtt) {
      const entry = dateMap.get(row.attendanceDate) || {
        date: row.attendanceDate,
        present: 0,
        absent: 0,
        leave: 0,
      };
      if (row.status === 'present') entry.present++;
      else if (row.status === 'absent') entry.absent++;
      else entry.leave++;
      dateMap.set(row.attendanceDate, entry);
    }
    const attendanceTrend = Array.from(dateMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-7)
      .map((d) => ({
        date: d.date.slice(5),
        present: d.present,
        absent: d.absent,
        leave: d.leave,
      }));

    // Fee breakdown by category for chart
    const feeByCategoryMap = new Map<string, { category: string; collected: number; pending: number }>();
    for (const inv of allInvoices) {
      const entry = feeByCategoryMap.get(inv.category) || {
        category: inv.category.charAt(0).toUpperCase() + inv.category.slice(1),
        collected: 0,
        pending: 0,
      };
      entry.collected += Number(inv.paidAmount);
      entry.pending += Number(inv.pendingAmount);
      feeByCategoryMap.set(inv.category, entry);
    }

    res.json({
      metrics: {
        totalStudents: allStudents.filter((s) => s.status === 'active').length,
        totalFaculty: allFaculty.filter((f) => f.status === 'active').length,
        totalClasses: allClasses.length,
        totalSections: allSections.length,
        todayPresentStudents: presentToday,
        todayAbsentStudents: absentToday,
        todayLeaveStudents: leaveToday,
        facultyPresentToday,
        totalFeeCollected: Math.round(totalFeeCollected * 100) / 100,
        pendingFees: Math.round(pendingFees * 100) / 100,
        overdueInvoices: overdueCount,
        pendingLeaveRequests: pendingLeaves.length,
        pendingPaymentApprovals: pendingApprovalPayments.length,
        pendingPaymentApprovalAmount: Math.round(pendingApprovalAmount * 100) / 100,
        pendingProfileRequests: pendingProfileReqs.length,
      },
      attendanceTrend,
      feeBreakdown: Array.from(feeByCategoryMap.values()),
      recentActivities: recentAudits,
    });
  } catch (error) {
    console.error('Admin dashboard error:', error);
    res.status(500).json({ error: 'Unable to load dashboard analytics.' });
  }
});

adminRouter.get('/school', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [school] = await db.select().from(schools).where(eq(schools.id, req.auth!.schoolId)).limit(1);
    const sessions = await db
      .select()
      .from(academicSessions)
      .where(eq(academicSessions.schoolId, req.auth!.schoolId));
    res.json({ school, sessions });
  } catch (error) {
    console.error('Get school failed:', error);
    res.status(500).json({ error: 'Failed to load school configuration.' });
  }
});

adminRouter.put('/school', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const parsed = updateSchoolSchema.safeParse(req.body);
    if (!parsed.success) {
      const details = parsed.error.issues
        .map((issue) => `${issue.path.join('.') || 'configuration'}: ${issue.message}`)
        .join('; ');
      res.status(400).json({ error: `Invalid school configuration details: ${details}` });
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

    await logAudit(req, 'SCHOOL_CONFIG_UPDATED', 'school', String(updated.id), `Updated school configuration for ${updated.name}.`);
    res.json({ school: updated });
  } catch (error) {
    console.error('Update school failed:', error);
    res.status(500).json({ error: 'Failed to save school configuration.' });
  }
});

adminRouter.put('/school/id-card', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  const parsed = updateIdCardConfigSchema.safeParse(req.body);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'ID card'}: ${issue.message}`)
      .join('; ');
    res.status(400).json({ error: `Invalid ID card settings: ${details}` });
    return;
  }

  try {
    const [updated] = await db
      .update(schools)
      .set({
        ...parsed.data,
        updatedAt: new Date(),
      })
      .where(eq(schools.id, req.auth!.schoolId))
      .returning();

    await logAudit(req, 'ID_CARD_CONFIG_UPDATED', 'school', String(updated.id), 'Updated digital ID card template and text.');
    res.json({ school: updated });
  } catch (error) {
    console.error('Update ID card settings failed:', error);
    res.status(500).json({ error: 'Failed to save ID card settings. Verify the latest Supabase schema is applied.' });
  }
});

adminRouter.post('/academic-sessions', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  const parsed = createAcademicSessionSchema.safeParse(req.body);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'session'}: ${issue.message}`)
      .join('; ');
    res.status(400).json({ error: `Invalid academic year details: ${details}` });
    return;
  }

  try {
    const schoolId = req.auth!.schoolId;
    const created = await db.transaction(async (tx) => {
      if (parsed.data.isCurrent) {
        await tx
          .update(academicSessions)
          .set({ isCurrent: false })
          .where(eq(academicSessions.schoolId, schoolId));
      }

      const [session] = await tx
        .insert(academicSessions)
        .values({ schoolId, ...parsed.data })
        .returning();
      return session;
    });

    await logAudit(req, 'ACADEMIC_SESSION_CREATED', 'academic_session', String(created.id), `Created academic year ${created.name}.`);
    res.status(201).json({ session: created });
  } catch (error) {
    console.error('Create academic year failed:', error);
    res.status(409).json({ error: 'Could not create academic year. Check that its name is unique.' });
  }
});

adminRouter.patch('/academic-sessions/:id/current', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    res.status(400).json({ error: 'Invalid academic year ID.' });
    return;
  }

  try {
    const schoolId = req.auth!.schoolId;
    const updated = await db.transaction(async (tx) => {
      const [target] = await tx
        .select()
        .from(academicSessions)
        .where(and(eq(academicSessions.id, id), eq(academicSessions.schoolId, schoolId)))
        .limit(1);
      if (!target) return null;

      await tx
        .update(academicSessions)
        .set({ isCurrent: false })
        .where(eq(academicSessions.schoolId, schoolId));
      const [session] = await tx
        .update(academicSessions)
        .set({ isCurrent: true })
        .where(and(eq(academicSessions.id, id), eq(academicSessions.schoolId, schoolId)))
        .returning();
      return session;
    });

    if (!updated) {
      res.status(404).json({ error: 'Academic year not found.' });
      return;
    }

    await logAudit(req, 'ACADEMIC_SESSION_ACTIVATED', 'academic_session', String(updated.id), `Set ${updated.name} as the current academic year.`);
    res.json({ session: updated });
  } catch (error) {
    console.error('Set current academic year failed:', error);
    res.status(500).json({ error: 'Could not change the current academic year.' });
  }
});

adminRouter.get('/audit-logs', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const logs = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.schoolId, req.auth!.schoolId))
      .orderBy(desc(auditLogs.createdAt))
      .limit(100);
    const allRoles = await db.select().from(roles);
    res.json({ logs, roles: allRoles });
  } catch (error) {
    console.error('Fetch audit logs failed:', error);
    res.status(500).json({ error: 'Failed to load audit logs.' });
  }
});

adminRouter.post('/delete-all-data', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const confirmText = typeof req.body?.confirmText === 'string' ? req.body.confirmText : '';
    if (!isValidDeleteAllConfirmation(confirmText)) {
      res.status(400).json({ error: 'Type DELETE ALL to confirm permanent deletion of all school data.' });
      return;
    }

    const schoolId = req.auth!.schoolId;
    const adminUserId = req.auth!.userId;

    await db.transaction(async (tx) => {
      const schoolExams = await tx
        .select({ id: examinations.id })
        .from(examinations)
        .where(eq(examinations.schoolId, schoolId));
      const examIds = schoolExams.map((e) => e.id);

      const schoolStudents = await tx
        .select({ id: students.id })
        .from(students)
        .where(eq(students.schoolId, schoolId));
      const studentIds = schoolStudents.map((s) => s.id);

      await tx.delete(notifications).where(eq(notifications.schoolId, schoolId));
      await tx.delete(auditLogs).where(eq(auditLogs.schoolId, schoolId));
      await tx.delete(paymentReceipts).where(eq(paymentReceipts.schoolId, schoolId));
      await tx.delete(feePayments).where(eq(feePayments.schoolId, schoolId));
      await tx.delete(feeReminders).where(eq(feeReminders.schoolId, schoolId));
      await tx.delete(studentFeeInvoices).where(eq(studentFeeInvoices.schoolId, schoolId));
      await tx.delete(feeStructures).where(eq(feeStructures.schoolId, schoolId));

      if (examIds.length > 0) {
        await tx.delete(reportCards).where(inArray(reportCards.examinationId, examIds));
        await tx.delete(examinationMarks).where(inArray(examinationMarks.examinationId, examIds));
        await tx.delete(examinationSubjects).where(inArray(examinationSubjects.examinationId, examIds));
      }
      await tx.delete(examinations).where(eq(examinations.schoolId, schoolId));

      await tx.delete(homework).where(eq(homework.schoolId, schoolId));
      await tx.delete(timetables).where(eq(timetables.schoolId, schoolId));
      await tx.delete(profileChangeRequests).where(eq(profileChangeRequests.schoolId, schoolId));
      await tx.delete(leaveRequests).where(eq(leaveRequests.schoolId, schoolId));
      await tx.delete(announcements).where(eq(announcements.schoolId, schoolId));
      await tx.delete(facultyAttendance).where(eq(facultyAttendance.schoolId, schoolId));
      await tx.delete(studentAttendance).where(eq(studentAttendance.schoolId, schoolId));

      if (studentIds.length > 0) {
        await tx.delete(studentParentLinks).where(inArray(studentParentLinks.studentId, studentIds));
      }
      await tx.delete(parentProfiles).where(eq(parentProfiles.schoolId, schoolId));
      await tx.delete(studentEnrollments).where(eq(studentEnrollments.schoolId, schoolId));
      await tx.delete(students).where(eq(students.schoolId, schoolId));

      await tx.delete(facultyAssignments).where(eq(facultyAssignments.schoolId, schoolId));
      await tx.delete(academicSessions).where(eq(academicSessions.schoolId, schoolId));
      await tx.delete(sections).where(eq(sections.schoolId, schoolId));
      await tx.delete(subjects).where(eq(subjects.schoolId, schoolId));
      await tx.delete(classes).where(eq(classes.schoolId, schoolId));
      await tx.delete(facultyProfiles).where(eq(facultyProfiles.schoolId, schoolId));

      await tx
        .delete(users)
        .where(and(eq(users.schoolId, schoolId), ne(users.id, adminUserId)));

      await tx.insert(auditLogs).values({
        schoolId,
        actorUserId: adminUserId,
        actorRole: 'admin',
        action: 'ALL_SCHOOL_DATA_DELETED',
        entityType: 'school',
        entityId: String(schoolId),
        summary: `${req.auth!.fullName} permanently deleted all operational school data.`,
      });
    });

    res.json({
      ok: true,
      message: 'All school operational data has been permanently deleted. Your admin account remains active.',
    });
  } catch (error) {
    console.error('Delete all data failed:', error);
    res.status(500).json({ error: 'Unable to delete all school data. Please retry.' });
  }
});

// --- CLASSES & SUBJECTS ---
classesRouter.get('/', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = req.auth!.schoolId;
    const [allClasses, allSections, allSubjects, allFaculty, allUsers, allEnrollments] = await Promise.all([
      db.select().from(classes).where(eq(classes.schoolId, schoolId)),
      db.select().from(sections).where(eq(sections.schoolId, schoolId)),
      db.select().from(subjects).where(eq(subjects.schoolId, schoolId)),
      db.select().from(facultyProfiles).where(eq(facultyProfiles.schoolId, schoolId)),
      db.select({ id: users.id, fullName: users.fullName }).from(users).where(eq(users.schoolId, schoolId)),
      db.select().from(studentEnrollments).where(eq(studentEnrollments.schoolId, schoolId)),
    ]);

    const userNameById = new Map(allUsers.map((u) => [u.id, u.fullName]));
    const facultyById = new Map(
      allFaculty.map((f) => [
        f.id,
        { id: f.id, facultyCode: f.facultyCode, fullName: userNameById.get(f.userId) || f.facultyCode },
      ]),
    );

    const visibleSectionIds =
      req.auth!.role === 'faculty' ? new Set(req.auth!.assignedSectionIds) : null;

    const enriched = allClasses
      .sort((a, b) => a.gradeLevel - b.gradeLevel)
      .map((cls) => {
        const clsSections = allSections
          .filter((s) => s.classId === cls.id && (!visibleSectionIds || visibleSectionIds.has(s.id)))
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((s) => ({
            ...s,
            headFaculty: s.headFacultyId ? facultyById.get(s.headFacultyId) || null : null,
            studentCount: allEnrollments.filter((e) => e.sectionId === s.id).length,
          }));
        const clsSubjects = allSubjects.filter((sub) => sub.classId === cls.id);
        return {
          ...cls,
          sections: clsSections,
          subjects: clsSubjects,
        };
      })
      .filter((cls) => req.auth!.role !== 'faculty' || cls.sections.length > 0);

    res.json({ classes: enriched });
  } catch (error) {
    console.error('Get classes failed:', error);
    res.status(500).json({ error: 'Unable to load classes and sections.' });
  }
});

const createClassSchema = z.object({
  name: z.string().trim().min(2).max(40),
  gradeLevel: z.number().int().min(1).max(12),
  description: z.string().max(120).optional(),
});

classesRouter.post('/', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const parsed = createClassSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid class name and grade level (1-12).' });
      return;
    }
    const [created] = await db
      .insert(classes)
      .values({
        schoolId: req.auth!.schoolId,
        name: parsed.data.name,
        gradeLevel: parsed.data.gradeLevel,
        description: parsed.data.description || null,
      })
      .returning();

    await logAudit(req, 'CLASS_CREATED', 'class', String(created.id), `Added ${created.name}.`);
    res.status(201).json({ class: created });
  } catch (error) {
    console.error('Create class failed:', error);
    res.status(409).json({ error: 'A class for that grade level already exists.' });
  }
});

const createSubjectSchema = z.object({
  name: z.string().trim().min(2).max(60),
  code: z.string().trim().min(2).max(20),
  credits: z.number().int().min(1).max(10).optional(),
});

classesRouter.post('/:classId/subjects', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const classId = Number(req.params.classId);
    const parsed = createSubjectSchema.safeParse(req.body);
    if (!Number.isInteger(classId) || !parsed.success) {
      res.status(400).json({ error: 'Provide valid subject name and code.' });
      return;
    }
    const [created] = await db
      .insert(subjects)
      .values({
        schoolId: req.auth!.schoolId,
        classId,
        name: parsed.data.name,
        code: parsed.data.code.toUpperCase(),
        credits: parsed.data.credits ?? 3,
      })
      .returning();

    await logAudit(req, 'SUBJECT_ASSIGNED', 'subject', String(created.id), `Added subject ${created.name} (${created.code}).`);
    res.status(201).json({ subject: created });
  } catch (error) {
    console.error('Add subject failed:', error);
    res.status(409).json({ error: 'Subject code already exists for this class.' });
  }
});

classesRouter.put('/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const parsed = z
      .object({
        name: z.string().trim().min(2).max(40).optional(),
        description: z.string().max(120).nullable().optional(),
      })
      .safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid class details.' });
      return;
    }
    const [updated] = await db
      .update(classes)
      .set({
        ...(parsed.data.name ? { name: parsed.data.name } : {}),
        ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
      })
      .where(and(eq(classes.id, id), eq(classes.schoolId, req.auth!.schoolId)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Class not found.' });
      return;
    }
    await logAudit(req, 'CLASS_UPDATED', 'class', String(id), `Updated class ${updated.name}.`);
    res.json({ class: updated });
  } catch (error) {
    console.error('Update class failed:', error);
    res.status(500).json({ error: 'Failed to update class.' });
  }
});

classesRouter.delete('/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid class ID.' });
      return;
    }
    const schoolId = req.auth!.schoolId;
    const enrolled = await db
      .select({ id: studentEnrollments.id })
      .from(studentEnrollments)
      .where(and(eq(studentEnrollments.classId, id), eq(studentEnrollments.schoolId, schoolId)))
      .limit(1);
    if (enrolled.length > 0) {
      res.status(409).json({ error: 'Cannot delete a class with enrolled students. Reassign or remove students first.' });
      return;
    }

    await db.transaction(async (tx) => {
      const classExams = await tx
        .select({ id: examinations.id })
        .from(examinations)
        .where(and(eq(examinations.classId, id), eq(examinations.schoolId, schoolId)));
      const examIds = classExams.map((e) => e.id);
      if (examIds.length > 0) {
        await tx.delete(reportCards).where(inArray(reportCards.examinationId, examIds));
        await tx.delete(examinationMarks).where(inArray(examinationMarks.examinationId, examIds));
        await tx.delete(examinationSubjects).where(inArray(examinationSubjects.examinationId, examIds));
        await tx.delete(examinations).where(inArray(examinations.id, examIds));
      }
      await tx.delete(facultyAssignments).where(and(eq(facultyAssignments.classId, id), eq(facultyAssignments.schoolId, schoolId)));
      await tx.delete(feeStructures).where(and(eq(feeStructures.classId, id), eq(feeStructures.schoolId, schoolId)));
      await tx.delete(sections).where(and(eq(sections.classId, id), eq(sections.schoolId, schoolId)));
      await tx.delete(subjects).where(and(eq(subjects.classId, id), eq(subjects.schoolId, schoolId)));
      await tx.delete(classes).where(and(eq(classes.id, id), eq(classes.schoolId, schoolId)));
    });

    await logAudit(req, 'CLASS_DELETED', 'class', String(id), `Deleted class #${id}.`);
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete class failed:', error);
    res.status(500).json({ error: 'Could not delete class.' });
  }
});

classesRouter.put('/:classId/subjects/:subjectId', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const classId = Number(req.params.classId);
    const subjectId = Number(req.params.subjectId);
    const parsed = z
      .object({
        name: z.string().trim().min(2).max(60),
        code: z.string().trim().min(2).max(20),
        credits: z.number().int().min(1).max(10).optional(),
      })
      .safeParse(req.body);
    if (!Number.isInteger(classId) || !Number.isInteger(subjectId) || !parsed.success) {
      res.status(400).json({ error: 'Invalid subject details.' });
      return;
    }

    const [updated] = await db
      .update(subjects)
      .set({
        name: parsed.data.name,
        code: parsed.data.code.toUpperCase(),
        ...(parsed.data.credits !== undefined ? { credits: parsed.data.credits } : {}),
      })
      .where(
        and(
          eq(subjects.id, subjectId),
          eq(subjects.classId, classId),
          eq(subjects.schoolId, req.auth!.schoolId),
        ),
      )
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Subject not found.' });
      return;
    }

    await logAudit(req, 'SUBJECT_UPDATED', 'subject', String(subjectId), `Updated subject ${updated.name} (${updated.code}).`);
    res.json({ subject: updated });
  } catch (error) {
    console.error('Update subject failed:', error);
    res.status(409).json({ error: 'Unable to update subject. Code may already exist in this class.' });
  }
});

classesRouter.delete('/:classId/subjects/:subjectId', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const classId = Number(req.params.classId);
    const subjectId = Number(req.params.subjectId);
    if (!Number.isInteger(classId) || !Number.isInteger(subjectId)) {
      res.status(400).json({ error: 'Invalid subject ID.' });
      return;
    }

    await db.transaction(async (tx) => {
      await tx.delete(examinationMarks).where(eq(examinationMarks.subjectId, subjectId));
      await tx.delete(examinationSubjects).where(eq(examinationSubjects.subjectId, subjectId));
      await tx.delete(timetables).where(eq(timetables.subjectId, subjectId));
      await tx.delete(homework).where(eq(homework.subjectId, subjectId));
      await tx
        .update(facultyAssignments)
        .set({ subjectId: null })
        .where(eq(facultyAssignments.subjectId, subjectId));
      await tx
        .delete(subjects)
        .where(
          and(
            eq(subjects.id, subjectId),
            eq(subjects.classId, classId),
            eq(subjects.schoolId, req.auth!.schoolId),
          ),
        );
    });

    await logAudit(req, 'SUBJECT_DELETED', 'subject', String(subjectId), `Deleted subject #${subjectId}.`);
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete subject failed:', error);
    res.status(500).json({ error: 'Could not delete subject.' });
  }
});

// --- SECTIONS ---
const createSectionSchema = z.object({
  classId: z.number().int().positive(),
  name: z.string().trim().min(1).max(10),
  roomNumber: z.string().max(20).optional(),
  capacity: z.number().int().min(5).max(100).optional(),
  headFacultyId: z.number().int().positive().nullable().optional(),
});

sectionsRouter.post('/', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const parsed = createSectionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid section parameters.' });
      return;
    }
    const [created] = await db
      .insert(sections)
      .values({
        schoolId: req.auth!.schoolId,
        classId: parsed.data.classId,
        name: parsed.data.name.toUpperCase(),
        roomNumber: parsed.data.roomNumber || null,
        capacity: parsed.data.capacity ?? 35,
        headFacultyId: parsed.data.headFacultyId ?? null,
      })
      .returning();

    if (parsed.data.headFacultyId) {
      const [session] = await db
        .select()
        .from(academicSessions)
        .where(and(eq(academicSessions.schoolId, req.auth!.schoolId), eq(academicSessions.isCurrent, true)))
        .limit(1);
      if (session) {
        await db
          .insert(facultyAssignments)
          .values({
            schoolId: req.auth!.schoolId,
            academicSessionId: session.id,
            facultyId: parsed.data.headFacultyId,
            classId: parsed.data.classId,
            sectionId: created.id,
            subjectId: null,
            isHeadFaculty: true,
          })
          .onConflictDoNothing();
      }
    }

    await logAudit(req, 'SECTION_CREATED', 'section', String(created.id), `Created Section ${created.name}.`);
    res.status(201).json({ section: created });
  } catch (error) {
    console.error('Create section failed:', error);
    res.status(409).json({ error: 'Section already exists in this class.' });
  }
});

const updateSectionSchema = z.object({
  name: z.string().trim().min(1).max(10).optional(),
  roomNumber: z.string().max(20).nullable().optional(),
  capacity: z.number().int().min(5).max(100).optional(),
  headFacultyId: z.number().int().positive().nullable().optional(),
});

sectionsRouter.put('/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const parsed = updateSectionSchema.safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid section update payload.' });
      return;
    }

    const [updated] = await db
      .update(sections)
      .set({
        ...(parsed.data.name ? { name: parsed.data.name.toUpperCase() } : {}),
        ...(parsed.data.roomNumber !== undefined ? { roomNumber: parsed.data.roomNumber } : {}),
        ...(parsed.data.capacity !== undefined ? { capacity: parsed.data.capacity } : {}),
        ...(parsed.data.headFacultyId !== undefined ? { headFacultyId: parsed.data.headFacultyId } : {}),
      })
      .where(and(eq(sections.id, id), eq(sections.schoolId, req.auth!.schoolId)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Section not found.' });
      return;
    }

    if (parsed.data.headFacultyId) {
      const [session] = await db
        .select()
        .from(academicSessions)
        .where(and(eq(academicSessions.schoolId, req.auth!.schoolId), eq(academicSessions.isCurrent, true)))
        .limit(1);
      if (session) {
        await db
          .insert(facultyAssignments)
          .values({
            schoolId: req.auth!.schoolId,
            academicSessionId: session.id,
            facultyId: parsed.data.headFacultyId,
            classId: updated.classId,
            sectionId: updated.id,
            subjectId: null,
            isHeadFaculty: true,
          })
          .onConflictDoNothing();
      }
    }

    await logAudit(req, 'SECTION_UPDATED', 'section', String(updated.id), `Updated Section ${updated.name} configuration.`);
    res.json({ section: updated });
  } catch (error) {
    console.error('Update section failed:', error);
    res.status(500).json({ error: 'Failed to update section.' });
  }
});

sectionsRouter.delete('/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid section ID.' });
      return;
    }
    const enrolled = await db
      .select({ id: studentEnrollments.id })
      .from(studentEnrollments)
      .where(eq(studentEnrollments.sectionId, id))
      .limit(1);

    if (enrolled.length > 0) {
      res.status(409).json({
        error: 'Cannot delete this section while active students are enrolled. Reassign students first.',
      });
      return;
    }

    const [deleted] = await db
      .delete(sections)
      .where(and(eq(sections.id, id), eq(sections.schoolId, req.auth!.schoolId)))
      .returning();

    if (!deleted) {
      res.status(404).json({ error: 'Section not found.' });
      return;
    }

    await logAudit(req, 'SECTION_DELETED', 'section', String(id), `Safely deleted empty Section ${deleted.name}.`);
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete section failed:', error);
    res.status(500).json({ error: 'Could not delete section.' });
  }
});

// --- STUDENTS ---
studentsRouter.get('/', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = req.auth!.schoolId;
    const sectionFilter = req.query.sectionId ? Number(req.query.sectionId) : null;
    const classFilter = req.query.classId ? Number(req.query.classId) : null;

    // Enforce section-level auth for faculty if filtering by section
    if (
      sectionFilter &&
      req.auth!.role === 'faculty' &&
      !canFacultyAccessSection(req.auth!.role, req.auth!.assignedSectionIds, sectionFilter)
    ) {
      res.status(403).json({ error: 'You are not authorized to access students in this section.' });
      return;
    }

    const [allStudents, allEnrollments, allClasses, allSections, allLinks, allParents, allAtt, allInvoices] =
      await Promise.all([
        db.select().from(students).where(eq(students.schoolId, schoolId)),
        db.select().from(studentEnrollments).where(eq(studentEnrollments.schoolId, schoolId)),
        db.select().from(classes).where(eq(classes.schoolId, schoolId)),
        db.select().from(sections).where(eq(sections.schoolId, schoolId)),
        db.select().from(studentParentLinks),
        db.select().from(parentProfiles).where(eq(parentProfiles.schoolId, schoolId)),
        db.select().from(studentAttendance).where(eq(studentAttendance.schoolId, schoolId)),
        db.select().from(studentFeeInvoices).where(eq(studentFeeInvoices.schoolId, schoolId)),
      ]);

    const classMap = new Map(allClasses.map((c) => [c.id, c]));
    const sectionMap = new Map(allSections.map((s) => [s.id, s]));
    const parentMap = new Map(allParents.map((p) => [p.id, p]));
    const enrollByStudent = new Map(allEnrollments.map((e) => [e.studentId, e]));

    const rows = allStudents
      .map((st) => {
        const enroll = enrollByStudent.get(st.id);
        const cls = enroll ? classMap.get(enroll.classId) : null;
        const sec = enroll ? sectionMap.get(enroll.sectionId) : null;
        const link = allLinks.find((l) =>
          l.studentId === st.id &&
          (req.auth!.role !== 'parent' || l.parentId === req.auth!.parentProfileId),
        );
        const parent = link ? parentMap.get(link.parentId) : null;

        const attRecords = allAtt
          .filter((a) => a.studentId === st.id)
          .map((a) => a.status as AttendanceStatus);
        const attSummary = computeAttendanceSummary(attRecords);
        const pendingFee = allInvoices
          .filter((inv) => inv.studentId === st.id)
          .reduce((sum, inv) => sum + Number(inv.pendingAmount), 0);

        return {
          ...st,
          classId: enroll?.classId ?? null,
          className: cls?.name ?? 'Unassigned',
          sectionId: enroll?.sectionId ?? null,
          sectionName: sec?.name ?? '-',
          rollNumber: enroll?.rollNumber ?? 0,
          parentName: parent?.fullName ?? 'Unlinked',
          parentMobile: parent?.mobile ?? '-',
          parentEmail: parent?.email ?? '-',
          attendancePercentage: attSummary.percentage,
          pendingFee: Math.round(pendingFee * 100) / 100,
        };
      })
      .filter((st) => {
        if (req.auth!.role === 'faculty') {
          if (!st.sectionId || !req.auth!.assignedSectionIds.includes(st.sectionId)) return false;
        }
        if (req.auth!.role === 'parent') {
          if (!req.auth!.linkedStudentIds.includes(st.id)) return false;
        }
        if (sectionFilter && st.sectionId !== sectionFilter) return false;
        if (classFilter && st.classId !== classFilter) return false;
        return true;
      })
      .sort((a, b) => a.rollNumber - b.rollNumber || a.fullName.localeCompare(b.fullName));

    res.json({ students: rows });
  } catch (error) {
    console.error('Get students failed:', error);
    res.status(500).json({ error: 'Unable to fetch student directory.' });
  }
});

const createStudentSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  studentCode: z.string().trim().min(2).max(50).optional().or(z.literal('')),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  gender: z.enum(['Male', 'Female', 'Other']),
  bloodGroup: z.string().max(10).optional(),
  address: z.string().trim().min(4).max(250),
  classId: z.number().int().positive(),
  sectionId: z.number().int().positive(),
  rollNumber: z.number().int().positive().optional(),
  parentName: z.string().trim().min(2).max(100),
  parentMobile: z.string().trim().min(7).max(20),
  parentEmail: z.string().email().optional().or(z.literal('')),
  parentPassword: z.string().min(6).max(128).optional().or(z.literal('')),
  relationship: z.string().max(30).optional(),
  photoUrl: z.string().max(1_800_000).optional(),
});

studentsRouter.post('/', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const parsed = createStudentSchema.safeParse(req.body);
    if (!parsed.success) {
      const fieldLabels: Record<string, string> = {
        fullName: 'student name',
        studentCode: 'student ID',
        dateOfBirth: 'date of birth',
        gender: 'gender',
        address: 'address',
        classId: 'class',
        sectionId: 'section',
        parentName: 'parent/guardian name',
        parentMobile: 'parent mobile number',
        parentEmail: 'parent email',
        parentPassword: 'parent password',
      };
      const invalidFields = [...new Set(parsed.error.issues.map((issue) => fieldLabels[String(issue.path[0])] || String(issue.path[0])))];
      res.status(400).json({ error: `Please check these fields: ${invalidFields.join(', ')}.` });
      return;
    }
    if (parsed.data.photoUrl !== undefined && !isValidStudentPhotoUrl(parsed.data.photoUrl)) {
      res.status(400).json({ error: 'Student photo must be a PNG, JPG, or WebP raster image.' });
      return;
    }

    const schoolId = req.auth!.schoolId;
    let [parentProf] = await db
      .select()
      .from(parentProfiles)
      .where(and(eq(parentProfiles.schoolId, schoolId), eq(parentProfiles.mobile, parsed.data.parentMobile)))
      .limit(1);
    const trimmedParentPassword = parsed.data.parentPassword?.trim() || '';
    if (!parentProf && trimmedParentPassword.length < 6) {
      res.status(400).json({
        error: 'Set a Parent Login Password (min 6 characters) when registering a new parent mobile number.',
      });
      return;
    }

    const [session] = await db
      .select()
      .from(academicSessions)
      .where(and(eq(academicSessions.schoolId, schoolId), eq(academicSessions.isCurrent, true)))
      .limit(1);

    if (!session) {
      res.status(400).json({ error: 'No active academic session configured.' });
      return;
    }

    const studentCode = parsed.data.studentCode?.trim().toUpperCase() || generateOpaqueCode(`STU-${new Date().getFullYear()}`);
    const [existingStudentCode] = await db
      .select({ id: students.id })
      .from(students)
      .where(or(eq(students.studentCode, studentCode), eq(students.admissionNumber, studentCode)))
      .limit(1);
    if (existingStudentCode) {
      res.status(409).json({ error: 'That student ID is already in use. Enter a different ID.' });
      return;
    }

    const existingSectionEnrollments = await db
      .select()
      .from(studentEnrollments)
      .where(
        and(
          eq(studentEnrollments.sectionId, parsed.data.sectionId),
          eq(studentEnrollments.academicSessionId, session.id),
        ),
      );
    const conflictingRoll = parsed.data.rollNumber
      ? existingSectionEnrollments.some((enrollment) => enrollment.rollNumber === parsed.data.rollNumber)
      : false;
    if (conflictingRoll) {
      res.status(409).json({ error: `Roll number ${parsed.data.rollNumber} is already assigned in this section.` });
      return;
    }
    const nextRoll =
      parsed.data.rollNumber ??
      Math.max(0, ...existingSectionEnrollments.map((enrollment) => enrollment.rollNumber)) + 1;
    const admissionNumber = generateOpaqueCode(`ADM-${new Date().getFullYear()}`);

    const [createdStudent] = await db
      .insert(students)
      .values({
        schoolId,
        studentCode,
        admissionNumber,
        fullName: parsed.data.fullName,
        dateOfBirth: parsed.data.dateOfBirth,
        gender: parsed.data.gender,
        bloodGroup: parsed.data.bloodGroup || null,
        photoUrl: parsed.data.photoUrl || null,
        address: parsed.data.address,
        emergencyContact: parsed.data.parentMobile,
        status: 'active',
      })
      .returning();

    await db.insert(studentEnrollments).values({
      schoolId,
      academicSessionId: session.id,
      studentId: createdStudent.id,
      classId: parsed.data.classId,
      sectionId: parsed.data.sectionId,
      rollNumber: nextRoll,
      status: 'enrolled',
    });

    let createdParentLoginCode: string | null = null;
    const isNewParent = !parentProf;

    if (!parentProf) {
      const [parentRole] = await db.select().from(roles).where(eq(roles.name, 'parent')).limit(1);
      const emailToUse =
        parsed.data.parentEmail && parsed.data.parentEmail.length > 3
          ? parsed.data.parentEmail.toLowerCase()
          : `parent.${parsed.data.parentMobile}@schoolos.local`;
      createdParentLoginCode = generateOpaqueCode('PAR-2026');

      const [parentUser] = await db
        .insert(users)
        .values({
          schoolId,
          roleId: parentRole.id,
          email: emailToUse,
          mobile: parsed.data.parentMobile,
          loginCode: createdParentLoginCode,
          fullName: parsed.data.parentName,
          passwordHash: hashPassword(trimmedParentPassword),
          isActive: true,
        })
        .returning();

      [parentProf] = await db
        .insert(parentProfiles)
        .values({
          schoolId,
          userId: parentUser.id,
          fullName: parsed.data.parentName,
          mobile: parsed.data.parentMobile,
          email: emailToUse,
          address: parsed.data.address,
        })
        .returning();
    } else if (trimmedParentPassword.length >= 6) {
      await db
        .update(users)
        .set({ passwordHash: hashPassword(trimmedParentPassword), updatedAt: new Date() })
        .where(and(eq(users.id, parentProf.userId), eq(users.schoolId, schoolId)));
    }

    await db
      .insert(studentParentLinks)
      .values({
        studentId: createdStudent.id,
        parentId: parentProf.id,
        relationship: parsed.data.relationship || 'Guardian',
        isPrimary: true,
      })
      .onConflictDoNothing();

    await logAudit(
      req,
      'STUDENT_CREATED',
      'student',
      String(createdStudent.id),
      `Enrolled student ${createdStudent.fullName} (${createdStudent.studentCode}).`,
    );

    res.status(201).json({
      student: createdStudent,
      parentLogin: {
        studentCode: createdStudent.studentCode,
        mobile: parentProf.mobile,
        email: parentProf.email,
        loginCode: createdParentLoginCode,
        isNewParent,
      },
    });
  } catch (error) {
    console.error('Create student failed:', error);
    res.status(500).json({ error: 'Unable to create student account.' });
  }
});

studentsRouter.get('/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid student ID.' });
      return;
    }

    const [student] = await db
      .select()
      .from(students)
      .where(and(eq(students.id, id), eq(students.schoolId, req.auth!.schoolId)))
      .limit(1);

    if (!student) {
      res.status(404).json({ error: 'Student record not found.' });
      return;
    }

    const [enrollment] = await db
      .select()
      .from(studentEnrollments)
      .where(eq(studentEnrollments.studentId, id))
      .limit(1);

    // Enforce strict backend authorization
    if (
      req.auth!.role === 'faculty' &&
      (!enrollment || !canFacultyAccessSection('faculty', req.auth!.assignedSectionIds, enrollment.sectionId))
    ) {
      res.status(403).json({ error: 'Forbidden: Student is not in your assigned section.' });
      return;
    }
    if (req.auth!.role === 'parent' && !canParentAccessStudent('parent', req.auth!.linkedStudentIds, id)) {
      res.status(403).json({ error: 'Forbidden: Student is not linked to your parent account.' });
      return;
    }

    const [cls, sec, links, attRows, invoices, payments, marks, reports, allSubjects, allExams] = await Promise.all([
      enrollment ? db.select().from(classes).where(eq(classes.id, enrollment.classId)).limit(1) : Promise.resolve([]),
      enrollment ? db.select().from(sections).where(eq(sections.id, enrollment.sectionId)).limit(1) : Promise.resolve([]),
      db.select().from(studentParentLinks).where(eq(studentParentLinks.studentId, id)),
      db
        .select()
        .from(studentAttendance)
        .where(eq(studentAttendance.studentId, id))
        .orderBy(desc(studentAttendance.attendanceDate))
        .limit(45),
      db
        .select()
        .from(studentFeeInvoices)
        .where(eq(studentFeeInvoices.studentId, id))
        .orderBy(desc(studentFeeInvoices.dueDate)),
      db.select().from(feePayments).where(eq(feePayments.studentId, id)).orderBy(desc(feePayments.paidAt)),
      db.select().from(examinationMarks).where(eq(examinationMarks.studentId, id)),
      db.select().from(reportCards).where(eq(reportCards.studentId, id)),
      db.select().from(subjects).where(eq(subjects.schoolId, req.auth!.schoolId)),
      db.select().from(examinations).where(eq(examinations.schoolId, req.auth!.schoolId)),
    ]);

    const parentIds = links
      .filter((link) =>
        req.auth!.role !== 'parent' || link.parentId === req.auth!.parentProfileId,
      )
      .map((link) => link.parentId);
    const linkedParents = parentIds.length
      ? await db.select().from(parentProfiles).where(inArray(parentProfiles.id, parentIds))
      : [];

    const subjectMap = new Map(allSubjects.map((s) => [s.id, s]));
    const examMap = new Map(allExams.map((e) => [e.id, e]));

    const filteredReports = reports
      .filter((rc) => {
        const exam = examMap.get(rc.examinationId);
        return req.auth!.role !== 'parent' || Boolean(exam?.isPublished);
      })
      .map((rc) => ({
        ...rc,
        examinationName: examMap.get(rc.examinationId)?.name ?? 'Examination',
        term: examMap.get(rc.examinationId)?.term ?? '',
        subjects: marks
          .filter((m) => m.examinationId === rc.examinationId)
          .map((m) => ({
            subjectName: subjectMap.get(m.subjectId)?.name ?? 'Subject',
            marksObtained: Number(m.marksObtained),
            maxMarks: m.maxMarks,
            grade: m.grade,
          })),
      }));

    res.json({
      student: {
        ...student,
        className: cls[0]?.name ?? 'Unassigned',
        sectionName: sec[0]?.name ?? '-',
        rollNumber: enrollment?.rollNumber ?? 0,
      },
      parents: linkedParents,
      attendanceSummary: computeAttendanceSummary(attRows.map((a) => a.status as AttendanceStatus)),
      attendanceHistory: attRows,
      invoices,
      payments,
      reportCards: filteredReports,
    });
  } catch (error) {
    console.error('Get student profile failed:', error);
    res.status(500).json({ error: 'Unable to load student profile.' });
  }
});

studentsRouter.patch('/:id/status', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const parsed = z.object({ status: z.enum(['active', 'graduated', 'suspended', 'withdrawn']) }).safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid status update.' });
      return;
    }
    const [updated] = await db
      .update(students)
      .set({ status: parsed.data.status, updatedAt: new Date() })
      .where(and(eq(students.id, id), eq(students.schoolId, req.auth!.schoolId)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    await logAudit(req, 'STUDENT_STATUS_UPDATED', 'student', String(id), `Set ${updated.fullName} status to ${updated.status}.`);
    res.json({ student: updated });
  } catch (error) {
    console.error('Student status error:', error);
    res.status(500).json({ error: 'Could not update student status.' });
  }
});

const updateStudentSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  gender: z.enum(['Male', 'Female', 'Other']).optional(),
  bloodGroup: z.string().max(10).nullable().optional(),
  address: z.string().trim().min(4).max(250).optional(),
  classId: z.number().int().positive().optional(),
  sectionId: z.number().int().positive().optional(),
  parentName: z.string().trim().min(2).max(100).optional(),
  parentMobile: z.string().trim().min(7).max(20).optional(),
  parentPassword: z.string().min(6).max(128).optional().or(z.literal('')),
  status: z.enum(['active', 'graduated', 'suspended', 'withdrawn']).optional(),
  photoUrl: z.string().max(1_800_000).nullable().optional(),
});

studentsRouter.put('/me/photo', requireAuth, requireRole('parent'), async (req: AuthRequest, res) => {
  const parsed = z.object({ photoUrl: z.string().nullable() }).safeParse(req.body);
  if (!parsed.success || !isValidStudentPhotoUrl(parsed.data.photoUrl)) {
    res.status(400).json({ error: 'Student photo must be a PNG, JPG, or WebP raster image.' });
    return;
  }
  const studentId = req.auth!.scopedStudentId;
  if (!studentId) {
    res.status(404).json({ error: 'No linked student is available for this account.' });
    return;
  }
  try {
    const [updated] = await db
      .update(students)
      .set({ photoUrl: parsed.data.photoUrl, updatedAt: new Date() })
      .where(and(eq(students.id, studentId), eq(students.schoolId, req.auth!.schoolId)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Linked student not found.' });
      return;
    }
    await logAudit(req, 'STUDENT_PHOTO_UPDATED', 'student', String(updated.id), `Updated self-service photo for ${updated.fullName}.`);
    res.json({ photoUrl: updated.photoUrl, student: updated });
  } catch (error) {
    console.error('Student self-service photo update failed:', error);
    res.status(500).json({ error: 'Could not update the student photo.' });
  }
});

studentsRouter.put('/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const parsed = updateStudentSchema.safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Provide valid student details.' });
      return;
    }
    if (parsed.data.photoUrl !== undefined && !isValidStudentPhotoUrl(parsed.data.photoUrl)) {
      res.status(400).json({ error: 'Student photo must be a PNG, JPG, or WebP raster image.' });
      return;
    }

    const schoolId = req.auth!.schoolId;
    const [existing] = await db
      .select()
      .from(students)
      .where(and(eq(students.id, id), eq(students.schoolId, schoolId)))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const [updated] = await db
      .update(students)
      .set({
        fullName: parsed.data.fullName,
        ...(parsed.data.dateOfBirth ? { dateOfBirth: parsed.data.dateOfBirth } : {}),
        ...(parsed.data.gender ? { gender: parsed.data.gender } : {}),
        ...(parsed.data.bloodGroup !== undefined ? { bloodGroup: parsed.data.bloodGroup } : {}),
        ...(parsed.data.address ? { address: parsed.data.address } : {}),
        ...(parsed.data.photoUrl !== undefined ? { photoUrl: parsed.data.photoUrl } : {}),
        ...(parsed.data.parentMobile ? { emergencyContact: parsed.data.parentMobile } : {}),
        ...(parsed.data.status ? { status: parsed.data.status } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(students.id, id), eq(students.schoolId, schoolId)))
      .returning();

    if (parsed.data.classId && parsed.data.sectionId) {
      await db
        .update(studentEnrollments)
        .set({ classId: parsed.data.classId, sectionId: parsed.data.sectionId })
        .where(and(eq(studentEnrollments.studentId, id), eq(studentEnrollments.schoolId, schoolId)));
    }

    const trimmedParentPassword = parsed.data.parentPassword?.trim() || '';
    if (parsed.data.parentName || parsed.data.parentMobile || trimmedParentPassword.length >= 6) {
      const [link] = await db
        .select()
        .from(studentParentLinks)
        .where(eq(studentParentLinks.studentId, id))
        .limit(1);
      if (link) {
        const [updatedParent] = await db
          .update(parentProfiles)
          .set({
            ...(parsed.data.parentName ? { fullName: parsed.data.parentName } : {}),
            ...(parsed.data.parentMobile ? { mobile: parsed.data.parentMobile } : {}),
            updatedAt: new Date(),
          })
          .where(and(eq(parentProfiles.id, link.parentId), eq(parentProfiles.schoolId, schoolId)))
          .returning();

        if (updatedParent) {
          await db
            .update(users)
            .set({
              ...(parsed.data.parentName ? { fullName: parsed.data.parentName } : {}),
              ...(parsed.data.parentMobile ? { mobile: parsed.data.parentMobile } : {}),
              ...(trimmedParentPassword.length >= 6
                ? { passwordHash: hashPassword(trimmedParentPassword) }
                : {}),
              updatedAt: new Date(),
            })
            .where(and(eq(users.id, updatedParent.userId), eq(users.schoolId, schoolId)));
        }
      }
    }

    await logAudit(req, 'STUDENT_UPDATED', 'student', String(id), `Updated student record for ${updated.fullName}.`);
    res.json({ student: updated });
  } catch (error) {
    console.error('Update student failed:', error);
    res.status(500).json({ error: 'Unable to update student record.' });
  }
});

studentsRouter.delete('/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid student ID.' });
      return;
    }

    const schoolId = req.auth!.schoolId;
    const [existing] = await db
      .select()
      .from(students)
      .where(and(eq(students.id, id), eq(students.schoolId, schoolId)))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    await db.transaction(async (tx) => {
      await tx.delete(paymentReceipts).where(and(eq(paymentReceipts.studentId, id), eq(paymentReceipts.schoolId, schoolId)));
      await tx.delete(feePayments).where(and(eq(feePayments.studentId, id), eq(feePayments.schoolId, schoolId)));
      await tx.delete(studentFeeInvoices).where(and(eq(studentFeeInvoices.studentId, id), eq(studentFeeInvoices.schoolId, schoolId)));
      await tx.delete(examinationMarks).where(eq(examinationMarks.studentId, id));
      await tx.delete(reportCards).where(eq(reportCards.studentId, id));
      await tx.delete(studentAttendance).where(and(eq(studentAttendance.studentId, id), eq(studentAttendance.schoolId, schoolId)));
      await tx.delete(leaveRequests).where(and(eq(leaveRequests.studentId, id), eq(leaveRequests.schoolId, schoolId)));
      await tx.delete(notifications).where(and(eq(notifications.studentId, id), eq(notifications.schoolId, schoolId)));
      await tx.delete(studentParentLinks).where(eq(studentParentLinks.studentId, id));
      await tx.delete(studentEnrollments).where(and(eq(studentEnrollments.studentId, id), eq(studentEnrollments.schoolId, schoolId)));
      await tx.delete(students).where(and(eq(students.id, id), eq(students.schoolId, schoolId)));
    });

    await logAudit(req, 'STUDENT_DELETED', 'student', String(id), `Deleted student ${existing.fullName} (${existing.studentCode}).`);
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete student failed:', error);
    res.status(500).json({ error: 'Could not delete student.' });
  }
});

// --- FACULTY ---
facultyRouter.get('/', requireAuth, requireRole('admin', 'faculty'), async (req: AuthRequest, res) => {
  try {
    const schoolId = req.auth!.schoolId;
    const [profiles, allUsers, assignments, allClasses, allSections, allSubjects, facAtt] = await Promise.all([
      db.select().from(facultyProfiles).where(eq(facultyProfiles.schoolId, schoolId)),
      db.select().from(users).where(eq(users.schoolId, schoolId)),
      db.select().from(facultyAssignments).where(eq(facultyAssignments.schoolId, schoolId)),
      db.select().from(classes).where(eq(classes.schoolId, schoolId)),
      db.select().from(sections).where(eq(sections.schoolId, schoolId)),
      db.select().from(subjects).where(eq(subjects.schoolId, schoolId)),
      db.select().from(facultyAttendance).where(eq(facultyAttendance.schoolId, schoolId)),
    ]);

    const userMap = new Map(allUsers.map((u) => [u.id, u]));
    const classMap = new Map(allClasses.map((c) => [c.id, c]));
    const sectionMap = new Map(allSections.map((s) => [s.id, s]));
    const subjectMap = new Map(allSubjects.map((s) => [s.id, s]));

    const visibleProfiles =
      req.auth!.role === 'faculty'
        ? profiles.filter((p) => p.id === req.auth!.facultyProfileId)
        : profiles;

    const result = visibleProfiles.map((p) => {
      const u = userMap.get(p.userId);
      const myAssigns = assignments
        .filter((a) => a.facultyId === p.id)
        .map((a) => ({
          id: a.id,
          classId: a.classId,
          className: classMap.get(a.classId)?.name ?? '',
          sectionId: a.sectionId,
          sectionName: sectionMap.get(a.sectionId)?.name ?? '',
          subjectId: a.subjectId,
          subjectName: a.subjectId ? subjectMap.get(a.subjectId)?.name ?? '' : 'Homeroom Head',
          isHeadFaculty: a.isHeadFaculty,
        }));
      const myAtt = facAtt.filter((a) => a.facultyId === p.id);
      const presentCount = myAtt.filter((a) => a.status === 'present' || a.status === 'late').length;

      return {
        ...p,
        fullName: u?.fullName ?? p.facultyCode,
        email: u?.email ?? '',
        avatarUrl: u?.avatarUrl ?? p.photoUrl,
        assignments: myAssigns,
        attendanceRate: myAtt.length ? Math.round((presentCount / myAtt.length) * 100) : 100,
      };
    });

    res.json({ faculty: result });
  } catch (error) {
    console.error('Get faculty failed:', error);
    res.status(500).json({ error: 'Unable to load faculty records.' });
  }
});

const createFacultySchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  facultyCode: z.string().trim().min(2).max(50).optional().or(z.literal('')),
  email: z.string().email(),
  phone: z.string().trim().min(7).max(20),
  password: z.string().min(6).max(128),
  department: z.string().trim().min(2).max(80),
  qualification: z.string().trim().min(2).max(80),
  designation: z.string().trim().min(2).max(80),
  isHeadFaculty: z.boolean().optional(),
  classId: z.number().int().positive().optional(),
  sectionId: z.number().int().positive().optional(),
  subjectId: z.number().int().positive().optional(),
  photoUrl: z.string().nullable().optional(),
});

facultyRouter.post('/', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const parsed = createFacultySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Complete all required faculty fields including a login password (min 6 chars).' });
      return;
    }
    if (parsed.data.photoUrl !== undefined && !isValidStudentPhotoUrl(parsed.data.photoUrl)) {
      res.status(400).json({ error: 'Faculty photo must be a PNG, JPG, or WebP raster image.' });
      return;
    }

    const schoolId = req.auth!.schoolId;
    const [facultyRole] = await db.select().from(roles).where(eq(roles.name, 'faculty')).limit(1);
    const facultyCode = parsed.data.facultyCode?.trim().toUpperCase() || generateOpaqueCode('FAC-2026');
    const [existingFacultyCode] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.loginCode, facultyCode))
      .limit(1);
    if (existingFacultyCode) {
      res.status(409).json({ error: 'That faculty ID is already in use. Enter a different ID.' });
      return;
    }

    const [createdUser] = await db
      .insert(users)
      .values({
        schoolId,
        roleId: facultyRole.id,
        email: parsed.data.email.toLowerCase(),
        mobile: parsed.data.phone,
        loginCode: facultyCode,
        fullName: parsed.data.fullName,
        passwordHash: hashPassword(parsed.data.password),
        isActive: true,
      })
      .returning();

    const [profile] = await db
      .insert(facultyProfiles)
      .values({
        schoolId,
        userId: createdUser.id,
        facultyCode,
        department: parsed.data.department,
        qualification: parsed.data.qualification,
        designation: parsed.data.designation,
        joiningDate: getTodayIsoDate(),
        phone: parsed.data.phone,
        photoUrl: parsed.data.photoUrl || null,
        isHeadFaculty: Boolean(parsed.data.isHeadFaculty),
        status: 'active',
      })
      .returning();

    if (parsed.data.classId && parsed.data.sectionId) {
      const [session] = await db
        .select()
        .from(academicSessions)
        .where(and(eq(academicSessions.schoolId, schoolId), eq(academicSessions.isCurrent, true)))
        .limit(1);

      if (session) {
        await db.insert(facultyAssignments).values({
          schoolId,
          academicSessionId: session.id,
          facultyId: profile.id,
          classId: parsed.data.classId,
          sectionId: parsed.data.sectionId,
          subjectId: parsed.data.subjectId ?? null,
          isHeadFaculty: Boolean(parsed.data.isHeadFaculty),
        });
      }
      if (parsed.data.isHeadFaculty) {
        await db
          .update(sections)
          .set({ headFacultyId: profile.id })
          .where(eq(sections.id, parsed.data.sectionId));
      }
    }

    await logAudit(
      req,
      'FACULTY_CREATED',
      'faculty',
      String(profile.id),
      `Created faculty account ${parsed.data.fullName} (${facultyCode}).`,
    );

    res.status(201).json({ faculty: { ...profile, fullName: createdUser.fullName, email: createdUser.email } });
  } catch (error) {
    console.error('Create faculty failed:', error);
    res.status(409).json({ error: 'A faculty account with that email already exists.' });
  }
});

const updateFacultySchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  facultyCode: z.string().trim().min(2).max(50).optional(),
  email: z.string().email(),
  phone: z.string().trim().min(7).max(20),
  department: z.string().trim().min(2).max(80),
  qualification: z.string().trim().min(2).max(80),
  designation: z.string().trim().min(2).max(80),
  isHeadFaculty: z.boolean().optional(),
  status: z.enum(['active', 'on_leave', 'inactive']).optional(),
  newPassword: z.string().min(6).max(128).optional().or(z.literal('')),
  photoUrl: z.string().nullable().optional(),
});

facultyRouter.put('/me/photo', requireAuth, requireRole('faculty'), async (req: AuthRequest, res) => {
  const parsed = z.object({ photoUrl: z.string().nullable() }).safeParse(req.body);
  if (!parsed.success || !isValidStudentPhotoUrl(parsed.data.photoUrl)) {
    res.status(400).json({ error: 'Faculty photo must be a PNG, JPG, or WebP raster image.' });
    return;
  }
  if (!req.auth!.facultyProfileId) {
    res.status(404).json({ error: 'Faculty profile not found.' });
    return;
  }
  try {
    const [profile] = await db
      .update(facultyProfiles)
      .set({ photoUrl: parsed.data.photoUrl, updatedAt: new Date() })
      .where(and(eq(facultyProfiles.id, req.auth!.facultyProfileId), eq(facultyProfiles.schoolId, req.auth!.schoolId)))
      .returning();
    if (!profile) {
      res.status(404).json({ error: 'Faculty profile not found.' });
      return;
    }
    await db
      .update(users)
      .set({ avatarUrl: parsed.data.photoUrl, updatedAt: new Date() })
      .where(eq(users.id, profile.userId));
    await logAudit(req, 'FACULTY_PHOTO_UPDATED', 'faculty', String(profile.id), 'Updated faculty ID card photo.');
    res.json({ photoUrl: profile.photoUrl });
  } catch (error) {
    console.error('Faculty photo update failed:', error);
    res.status(500).json({ error: 'Could not update the faculty photo.' });
  }
});

facultyRouter.put('/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const parsed = updateFacultySchema.safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Provide valid faculty details.' });
      return;
    }
    if (parsed.data.photoUrl !== undefined && !isValidStudentPhotoUrl(parsed.data.photoUrl)) {
      res.status(400).json({ error: 'Faculty photo must be a PNG, JPG, or WebP raster image.' });
      return;
    }

    const schoolId = req.auth!.schoolId;
    const [existing] = await db
      .select()
      .from(facultyProfiles)
      .where(and(eq(facultyProfiles.id, id), eq(facultyProfiles.schoolId, schoolId)))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Faculty profile not found.' });
      return;
    }

    const facultyCode = parsed.data.facultyCode?.trim().toUpperCase();
    if (facultyCode) {
      const [profileConflict] = await db
        .select({ id: facultyProfiles.id })
        .from(facultyProfiles)
        .where(and(eq(facultyProfiles.facultyCode, facultyCode), ne(facultyProfiles.id, id)))
        .limit(1);
      const [loginConflict] = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.loginCode, facultyCode), ne(users.id, existing.userId)))
        .limit(1);
      if (profileConflict || loginConflict) {
        res.status(409).json({ error: 'That faculty ID is already in use. Enter a different ID.' });
        return;
      }
    }

    const trimmedNewPw = parsed.data.newPassword?.trim() || '';
    const updatedProfile = await db.transaction(async (tx) => {
      const [profile] = await tx
        .update(facultyProfiles)
        .set({
          ...(facultyCode ? { facultyCode } : {}),
          department: parsed.data.department,
          qualification: parsed.data.qualification,
          designation: parsed.data.designation,
          phone: parsed.data.phone,
          ...(parsed.data.photoUrl !== undefined ? { photoUrl: parsed.data.photoUrl } : {}),
          ...(parsed.data.isHeadFaculty !== undefined ? { isHeadFaculty: parsed.data.isHeadFaculty } : {}),
          ...(parsed.data.status ? { status: parsed.data.status } : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(facultyProfiles.id, id), eq(facultyProfiles.schoolId, schoolId)))
        .returning();

      await tx
        .update(users)
        .set({
          fullName: parsed.data.fullName,
          email: parsed.data.email.toLowerCase(),
          mobile: parsed.data.phone,
          ...(facultyCode ? { loginCode: facultyCode } : {}),
          isActive: (parsed.data.status ?? profile.status) !== 'inactive',
          ...(trimmedNewPw.length >= 6 ? { passwordHash: hashPassword(trimmedNewPw) } : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(users.id, existing.userId), eq(users.schoolId, schoolId)));
      return profile;
    });

    await logAudit(
      req,
      'FACULTY_UPDATED',
      'faculty',
      String(id),
      `Updated faculty member ${parsed.data.fullName}${facultyCode ? ` (${facultyCode})` : ''}.`,
    );
    res.json({ faculty: { ...updatedProfile, fullName: parsed.data.fullName, email: parsed.data.email.toLowerCase() } });
  } catch (error) {
    console.error('Update faculty failed:', error);
    res.status(409).json({ error: 'Unable to update faculty member. Email may already be in use.' });
  }
});

facultyRouter.delete('/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid faculty ID.' });
      return;
    }

    const schoolId = req.auth!.schoolId;
    const [existing] = await db
      .select()
      .from(facultyProfiles)
      .where(and(eq(facultyProfiles.id, id), eq(facultyProfiles.schoolId, schoolId)))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Faculty profile not found.' });
      return;
    }

    await db.transaction(async (tx) => {
      await tx
        .update(sections)
        .set({ headFacultyId: null })
        .where(and(eq(sections.headFacultyId, id), eq(sections.schoolId, schoolId)));
      await tx
        .update(timetables)
        .set({ facultyId: null })
        .where(and(eq(timetables.facultyId, id), eq(timetables.schoolId, schoolId)));
      await tx.delete(homework).where(and(eq(homework.facultyId, id), eq(homework.schoolId, schoolId)));
      await tx.delete(facultyAssignments).where(and(eq(facultyAssignments.facultyId, id), eq(facultyAssignments.schoolId, schoolId)));
      await tx.delete(facultyAttendance).where(and(eq(facultyAttendance.facultyId, id), eq(facultyAttendance.schoolId, schoolId)));
      await tx.delete(leaveRequests).where(and(eq(leaveRequests.facultyId, id), eq(leaveRequests.schoolId, schoolId)));
      await tx.delete(facultyProfiles).where(and(eq(facultyProfiles.id, id), eq(facultyProfiles.schoolId, schoolId)));

      // Detach historical user foreign keys before removing user account
      await tx
        .update(studentAttendance)
        .set({ markedByUserId: req.auth!.userId })
        .where(eq(studentAttendance.markedByUserId, existing.userId));
      await tx
        .update(studentAttendance)
        .set({ editedByUserId: null })
        .where(eq(studentAttendance.editedByUserId, existing.userId));
      await tx
        .update(examinationMarks)
        .set({ enteredByUserId: req.auth!.userId })
        .where(eq(examinationMarks.enteredByUserId, existing.userId));
      await tx
        .update(feePayments)
        .set({ recordedByUserId: req.auth!.userId })
        .where(eq(feePayments.recordedByUserId, existing.userId));
      await tx
        .update(feePayments)
        .set({ approvedByUserId: null })
        .where(eq(feePayments.approvedByUserId, existing.userId));
      await tx
        .update(announcements)
        .set({ createdByUserId: req.auth!.userId })
        .where(eq(announcements.createdByUserId, existing.userId));
      await tx
        .update(leaveRequests)
        .set({ reviewedByUserId: null })
        .where(eq(leaveRequests.reviewedByUserId, existing.userId));
      await tx
        .update(auditLogs)
        .set({ actorUserId: null })
        .where(eq(auditLogs.actorUserId, existing.userId));
      await tx.delete(leaveRequests).where(eq(leaveRequests.requesterUserId, existing.userId));
      await tx.delete(notifications).where(eq(notifications.recipientUserId, existing.userId));
      await tx.delete(users).where(and(eq(users.id, existing.userId), eq(users.schoolId, schoolId)));
    });

    await logAudit(req, 'FACULTY_DELETED', 'faculty', String(id), `Removed faculty member ${existing.facultyCode}.`);
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete faculty failed:', error);
    res.status(500).json({ error: 'Could not delete faculty member.' });
  }
});
