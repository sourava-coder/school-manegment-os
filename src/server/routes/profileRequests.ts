import { Router } from 'express';
import { and, desc, eq, ne } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  classes,
  facultyProfiles,
  notifications,
  parentProfiles,
  profileChangeRequests,
  roles,
  sections,
  studentEnrollments,
  students,
  users,
} from '../../db/schema.ts';
import { logAudit, requireAuth, requireRole, type AuthRequest } from '../../middleware/auth.ts';
import {
  ALLOWED_FACULTY_PROFILE_FIELDS,
  ALLOWED_STUDENT_PARENT_PROFILE_FIELDS,
  buildProfileChangeDiff,
  canParentAccessStudent,
  PROFILE_FIELD_LABELS,
} from '../../lib/schoolLogic.ts';

export const profileRequestsRouter = Router();

const parentProfileChangesSchema = z.object({
  studentFullName: z.string().trim().min(2).max(100).optional(),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format.').optional(),
  gender: z.enum(['Male', 'Female', 'Other']).optional(),
  bloodGroup: z.string().trim().max(10).optional(),
  address: z.string().trim().min(4).max(250).optional(),
  emergencyContact: z.string().trim().max(40).optional(),
  parentFullName: z.string().trim().min(2).max(100).optional(),
  parentMobile: z.string().trim().min(7).max(20).optional(),
  parentEmail: z.string().trim().email().max(120).optional(),
  parentOccupation: z.string().trim().max(100).optional(),
});

const facultyProfileChangesSchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  phone: z.string().trim().min(7).max(20).optional(),
  email: z.string().trim().email().max(120).optional(),
  department: z.string().trim().min(2).max(80).optional(),
  qualification: z.string().trim().min(2).max(100).optional(),
  designation: z.string().trim().min(2).max(80).optional(),
  address: z.string().trim().max(250).optional(),
});

const createRequestBodySchema = z.object({
  requestedChanges: z.record(z.string(), z.string().nullable().optional()),
  reason: z.string().trim().max(300).optional(),
});

const reviewDecisionSchema = z.object({
  reviewNote: z.string().trim().max(250).optional(),
});

async function getSchoolAdminUserIds(schoolId: number): Promise<number[]> {
  const [adminRole] = await db.select().from(roles).where(eq(roles.name, 'admin')).limit(1);
  if (!adminRole) return [];
  const adminUsers = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.schoolId, schoolId), eq(users.roleId, adminRole.id), eq(users.isActive, true)));
  return adminUsers.map((u) => u.id);
}

// --- GET LIVE EDITABLE PROFILE SNAPSHOT FOR LOGGED-IN PARENT OR FACULTY ---
profileRequestsRouter.get('/my-profile', requireAuth, requireRole('parent', 'faculty'), async (req: AuthRequest, res) => {
  try {
    const schoolId = req.auth!.schoolId;

    if (req.auth!.role === 'parent') {
      const scopedStudentId = req.auth!.linkedStudentIds[0];
      if (!scopedStudentId || !req.auth!.parentProfileId) {
        res.status(404).json({ error: 'Student or parent profile not found.' });
        return;
      }

      const [[student], [parent], [userRow], [enrollment]] = await Promise.all([
        db
          .select()
          .from(students)
          .where(and(eq(students.id, scopedStudentId), eq(students.schoolId, schoolId)))
          .limit(1),
        db
          .select()
          .from(parentProfiles)
          .where(and(eq(parentProfiles.id, req.auth!.parentProfileId), eq(parentProfiles.schoolId, schoolId)))
          .limit(1),
        db.select().from(users).where(eq(users.id, req.auth!.userId)).limit(1),
        db
          .select()
          .from(studentEnrollments)
          .where(and(eq(studentEnrollments.studentId, scopedStudentId), eq(studentEnrollments.schoolId, schoolId)))
          .orderBy(desc(studentEnrollments.enrolledAt))
          .limit(1),
      ]);

      if (!student || !parent || !userRow) {
        res.status(404).json({ error: 'Profile record not found.' });
        return;
      }

      const [[cls], [sec]] = await Promise.all([
        enrollment ? db.select().from(classes).where(eq(classes.id, enrollment.classId)).limit(1) : Promise.resolve([undefined]),
        enrollment ? db.select().from(sections).where(eq(sections.id, enrollment.sectionId)).limit(1) : Promise.resolve([undefined]),
      ]);

      res.json({
        targetType: 'student_parent',
        profile: {
          studentId: student.id,
          studentCode: student.studentCode,
          admissionNumber: student.admissionNumber,
          className: cls?.name ?? '',
          sectionName: sec?.name ?? '',
          rollNumber: enrollment?.rollNumber ?? 0,
          studentFullName: student.fullName,
          dateOfBirth: student.dateOfBirth,
          gender: student.gender,
          bloodGroup: student.bloodGroup ?? '',
          address: student.address,
          emergencyContact: student.emergencyContact ?? '',
          parentFullName: parent.fullName,
          parentMobile: parent.mobile,
          parentEmail: parent.email,
          parentOccupation: parent.occupation ?? '',
        },
      });
      return;
    }

    // Faculty self-profile snapshot
    if (!req.auth!.facultyProfileId) {
      res.status(404).json({ error: 'Faculty profile not found.' });
      return;
    }

    const [[fac], [userRow]] = await Promise.all([
      db
        .select()
        .from(facultyProfiles)
        .where(and(eq(facultyProfiles.id, req.auth!.facultyProfileId), eq(facultyProfiles.schoolId, schoolId)))
        .limit(1),
      db.select().from(users).where(eq(users.id, req.auth!.userId)).limit(1),
    ]);

    if (!fac || !userRow) {
      res.status(404).json({ error: 'Faculty profile not found.' });
      return;
    }

    res.json({
      targetType: 'faculty',
      profile: {
        facultyProfileId: fac.id,
        facultyCode: fac.facultyCode,
        fullName: userRow.fullName,
        phone: fac.phone,
        email: userRow.email,
        department: fac.department,
        qualification: fac.qualification,
        designation: fac.designation,
        address: fac.address ?? '',
      },
    });
  } catch (error) {
    console.error('Fetch editable profile snapshot failed:', error);
    res.status(500).json({ error: 'Unable to load profile details.' });
  }
});

// --- LIST PROFILE CHANGE REQUESTS (ADMIN: ALL SCHOOL; PARENT/FACULTY: OWN ONLY) ---
profileRequestsRouter.get('/', requireAuth, requireRole('admin', 'faculty', 'parent'), async (req: AuthRequest, res) => {
  try {
    const schoolId = req.auth!.schoolId;
    const isAdmin = req.auth!.role === 'admin';

    const rawRequests = await db
      .select()
      .from(profileChangeRequests)
      .where(
        isAdmin
          ? eq(profileChangeRequests.schoolId, schoolId)
          : and(
              eq(profileChangeRequests.schoolId, schoolId),
              eq(profileChangeRequests.requesterUserId, req.auth!.userId),
            ),
      )
      .orderBy(desc(profileChangeRequests.createdAt));

    const [allUsers, allStudents, allFaculty, allEnrollments, allClasses, allSections] = await Promise.all([
      db.select({ id: users.id, fullName: users.fullName }).from(users).where(eq(users.schoolId, schoolId)),
      db.select().from(students).where(eq(students.schoolId, schoolId)),
      db.select().from(facultyProfiles).where(eq(facultyProfiles.schoolId, schoolId)),
      db.select().from(studentEnrollments).where(eq(studentEnrollments.schoolId, schoolId)),
      db.select().from(classes).where(eq(classes.schoolId, schoolId)),
      db.select().from(sections).where(eq(sections.schoolId, schoolId)),
    ]);

    const userMap = new Map(allUsers.map((u) => [u.id, u.fullName]));
    const studentMap = new Map(allStudents.map((s) => [s.id, s]));
    const facultyMap = new Map(allFaculty.map((f) => [f.id, f]));
    const enrollMap = new Map(allEnrollments.map((e) => [e.studentId, e]));
    const clsMap = new Map(allClasses.map((c) => [c.id, c.name]));
    const secMap = new Map(allSections.map((s) => [s.id, s.name]));

    const mapped = rawRequests.map((r) => {
      let targetLabel = userMap.get(r.requesterUserId) ?? 'Account';
      let targetCode = '';

      if (r.targetType === 'student_parent' && r.studentId) {
        const st = studentMap.get(r.studentId);
        const enr = enrollMap.get(r.studentId);
        const clsName = enr ? clsMap.get(enr.classId) ?? '' : '';
        const secName = enr ? secMap.get(enr.sectionId) ?? '' : '';
        targetLabel = st
          ? `${st.fullName}${clsName ? ` (${clsName}-${secName})` : ''}`
          : 'Student Profile';
        targetCode = st?.studentCode ?? '';
      } else if (r.targetType === 'faculty' && r.facultyProfileId) {
        const fac = facultyMap.get(r.facultyProfileId);
        const facName = fac ? userMap.get(fac.userId) ?? fac.facultyCode : 'Faculty';
        targetLabel = fac ? `${facName} (${fac.department})` : 'Faculty Profile';
        targetCode = fac?.facultyCode ?? '';
      }

      return {
        id: r.id,
        requesterRole: r.requesterRole,
        requesterName: userMap.get(r.requesterUserId) ?? 'User',
        targetType: r.targetType,
        targetLabel,
        targetCode,
        studentId: r.studentId,
        facultyProfileId: r.facultyProfileId,
        currentValues: r.currentValues,
        requestedChanges: r.requestedChanges,
        reason: r.reason,
        status: r.status,
        reviewNote: r.reviewNote,
        reviewedByName: r.reviewedByUserId ? userMap.get(r.reviewedByUserId) ?? 'School Admin' : null,
        reviewedAt: r.reviewedAt,
        createdAt: r.createdAt,
      };
    });

    // Sort pending first for Admin review convenience
    if (isAdmin) {
      mapped.sort((a, b) => {
        if (a.status === 'pending' && b.status !== 'pending') return -1;
        if (a.status !== 'pending' && b.status === 'pending') return 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
    }

    res.json({
      requests: mapped,
      pendingCount: mapped.filter((m) => m.status === 'pending').length,
    });
  } catch (error) {
    console.error('List profile change requests failed:', error);
    res.status(500).json({ error: 'Unable to load profile update requests.' });
  }
});

// --- SUBMIT PROFILE EDIT REQUEST (PARENT/STUDENT OR FACULTY -> PENDING ADMIN APPROVAL) ---
profileRequestsRouter.post('/', requireAuth, requireRole('parent', 'faculty'), async (req: AuthRequest, res) => {
  try {
    const parsedBody = createRequestBodySchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'Please submit valid profile fields.' });
      return;
    }

    const schoolId = req.auth!.schoolId;
    const reason = parsedBody.data.reason?.trim() || null;

    if (req.auth!.role === 'parent') {
      const scopedStudentId = req.auth!.linkedStudentIds[0];
      const parentProfileId = req.auth!.parentProfileId;
      if (!scopedStudentId || !parentProfileId || !canParentAccessStudent('parent', req.auth!.linkedStudentIds, scopedStudentId)) {
        res.status(403).json({ error: 'Forbidden: Student profile is not linked to your login.' });
        return;
      }

      // Block duplicate pending request for same student
      const existingPending = await db
        .select({ id: profileChangeRequests.id })
        .from(profileChangeRequests)
        .where(
          and(
            eq(profileChangeRequests.schoolId, schoolId),
            eq(profileChangeRequests.studentId, scopedStudentId),
            eq(profileChangeRequests.status, 'pending'),
          ),
        )
        .limit(1);

      if (existingPending.length > 0) {
        res.status(409).json({
          error: 'You already have a pending profile update request awaiting Admin approval. Cancel it first if you wish to revise it.',
        });
        return;
      }

      const validated = parentProfileChangesSchema.safeParse(parsedBody.data.requestedChanges);
      if (!validated.success) {
        const firstMsg = validated.error.issues[0]?.message || 'Please check the edited student/parent details.';
        res.status(400).json({ error: firstMsg });
        return;
      }

      const [[student], [parent]] = await Promise.all([
        db.select().from(students).where(and(eq(students.id, scopedStudentId), eq(students.schoolId, schoolId))).limit(1),
        db.select().from(parentProfiles).where(and(eq(parentProfiles.id, parentProfileId), eq(parentProfiles.schoolId, schoolId))).limit(1),
      ]);

      if (!student || !parent) {
        res.status(404).json({ error: 'Student or parent profile not found.' });
        return;
      }

      const currentSnapshot: Record<string, string> = {
        studentFullName: student.fullName,
        dateOfBirth: student.dateOfBirth,
        gender: student.gender,
        bloodGroup: student.bloodGroup ?? '',
        address: student.address,
        emergencyContact: student.emergencyContact ?? '',
        parentFullName: parent.fullName,
        parentMobile: parent.mobile,
        parentEmail: parent.email,
        parentOccupation: parent.occupation ?? '',
      };

      const diff = buildProfileChangeDiff(
        ALLOWED_STUDENT_PARENT_PROFILE_FIELDS,
        currentSnapshot,
        validated.data as Record<string, string | undefined>,
      );

      if (diff.changedKeys.length === 0) {
        res.status(400).json({ error: 'Please modify at least one detail before sending a request to Admin.' });
        return;
      }

      const [created] = await db
        .insert(profileChangeRequests)
        .values({
          schoolId,
          requesterUserId: req.auth!.userId,
          requesterRole: 'parent',
          targetType: 'student_parent',
          studentId: student.id,
          parentProfileId: parent.id,
          facultyProfileId: null,
          currentValues: diff.currentValues,
          requestedChanges: diff.requestedChanges,
          reason,
          status: 'pending',
        })
        .returning();

      const fieldList = diff.changedKeys.map((k) => PROFILE_FIELD_LABELS[k] || k).join(', ');
      const adminIds = await getSchoolAdminUserIds(schoolId);
      for (const adminUid of adminIds) {
        await db.insert(notifications).values({
          schoolId,
          recipientUserId: adminUid,
          studentId: student.id,
          type: 'profile_change_request',
          title: `Profile Edit Approval Needed — ${student.fullName} (${student.studentCode})`,
          body: `${req.auth!.fullName} requested updates to: ${fieldList}.${reason ? ` Note: ${reason}` : ''} Review and approve in Profile Approvals.`,
        });
      }

      await logAudit(
        req,
        'PROFILE_CHANGE_REQUESTED',
        'student',
        student.studentCode,
        `Parent ${req.auth!.fullName} requested profile correction for ${student.fullName} (${fieldList}).`,
      );

      res.status(201).json({
        request: created,
        message: 'Profile edit request sent to School Admin! Your details will update automatically once Admin approves.',
      });
      return;
    }

    // FACULTY SELF-PROFILE EDIT REQUEST
    const facultyProfileId = req.auth!.facultyProfileId;
    if (!facultyProfileId) {
      res.status(403).json({ error: 'Faculty profile not found for this account.' });
      return;
    }

    const existingPending = await db
      .select({ id: profileChangeRequests.id })
      .from(profileChangeRequests)
      .where(
        and(
          eq(profileChangeRequests.schoolId, schoolId),
          eq(profileChangeRequests.facultyProfileId, facultyProfileId),
          eq(profileChangeRequests.status, 'pending'),
        ),
      )
      .limit(1);

    if (existingPending.length > 0) {
      res.status(409).json({
        error: 'You already have a pending profile update request awaiting Admin approval. Cancel it first to submit a revised request.',
      });
      return;
    }

    const validated = facultyProfileChangesSchema.safeParse(parsedBody.data.requestedChanges);
    if (!validated.success) {
      const firstMsg = validated.error.issues[0]?.message || 'Please check the edited faculty profile fields.';
      res.status(400).json({ error: firstMsg });
      return;
    }

    const [[fac], [userRow]] = await Promise.all([
      db.select().from(facultyProfiles).where(and(eq(facultyProfiles.id, facultyProfileId), eq(facultyProfiles.schoolId, schoolId))).limit(1),
      db.select().from(users).where(eq(users.id, req.auth!.userId)).limit(1),
    ]);

    if (!fac || !userRow) {
      res.status(404).json({ error: 'Faculty profile not found.' });
      return;
    }

    const currentSnapshot: Record<string, string> = {
      fullName: userRow.fullName,
      phone: fac.phone,
      email: userRow.email,
      department: fac.department,
      qualification: fac.qualification,
      designation: fac.designation,
      address: fac.address ?? '',
    };

    const diff = buildProfileChangeDiff(
      ALLOWED_FACULTY_PROFILE_FIELDS,
      currentSnapshot,
      validated.data as Record<string, string | undefined>,
    );

    if (diff.changedKeys.length === 0) {
      res.status(400).json({ error: 'Please modify at least one detail before sending a request to Admin.' });
      return;
    }

    const [created] = await db
      .insert(profileChangeRequests)
      .values({
        schoolId,
        requesterUserId: req.auth!.userId,
        requesterRole: 'faculty',
        targetType: 'faculty',
        studentId: null,
        parentProfileId: null,
        facultyProfileId: fac.id,
        currentValues: diff.currentValues,
        requestedChanges: diff.requestedChanges,
        reason,
        status: 'pending',
      })
      .returning();

    const fieldList = diff.changedKeys.map((k) => PROFILE_FIELD_LABELS[k] || k).join(', ');
    const adminIds = await getSchoolAdminUserIds(schoolId);
    for (const adminUid of adminIds) {
      await db.insert(notifications).values({
        schoolId,
        recipientUserId: adminUid,
        studentId: null,
        type: 'profile_change_request',
        title: `Faculty Profile Edit Request — ${userRow.fullName} (${fac.facultyCode})`,
        body: `${userRow.fullName} requested updates to: ${fieldList}.${reason ? ` Note: ${reason}` : ''} Review and approve in Profile Approvals.`,
      });
    }

    await logAudit(
      req,
      'PROFILE_CHANGE_REQUESTED',
      'faculty',
      fac.facultyCode,
      `Faculty ${userRow.fullName} requested profile correction (${fieldList}).`,
    );

    res.status(201).json({
      request: created,
      message: 'Profile edit request sent to School Admin! Your details will update once Admin approves.',
    });
  } catch (error) {
    console.error('Create profile change request failed:', error);
    res.status(500).json({ error: 'Unable to submit profile edit request.' });
  }
});

// --- CANCEL OWN PENDING REQUEST (PARENT OR FACULTY) ---
profileRequestsRouter.delete('/:id', requireAuth, requireRole('parent', 'faculty'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid request ID.' });
      return;
    }

    const [deleted] = await db
      .delete(profileChangeRequests)
      .where(
        and(
          eq(profileChangeRequests.id, id),
          eq(profileChangeRequests.schoolId, req.auth!.schoolId),
          eq(profileChangeRequests.requesterUserId, req.auth!.userId),
          eq(profileChangeRequests.status, 'pending'),
        ),
      )
      .returning();

    if (!deleted) {
      res.status(404).json({ error: 'Pending request not found or already reviewed by Admin.' });
      return;
    }

    res.json({ ok: true, message: 'Pending profile edit request cancelled.' });
  } catch (error) {
    console.error('Cancel profile request failed:', error);
    res.status(500).json({ error: 'Could not cancel request.' });
  }
});

// --- ADMIN APPROVE PROFILE CHANGE REQUEST (ATOMICALLY UPDATES LIVE PROFILE) ---
profileRequestsRouter.post('/:id/approve', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid profile request ID.' });
      return;
    }
    const parsed = reviewDecisionSchema.safeParse(req.body ?? {});
    const reviewNote = parsed.success ? parsed.data.reviewNote?.trim() || null : null;
    const schoolId = req.auth!.schoolId;

    const [requestRow] = await db
      .select()
      .from(profileChangeRequests)
      .where(and(eq(profileChangeRequests.id, id), eq(profileChangeRequests.schoolId, schoolId)))
      .limit(1);

    if (!requestRow) {
      res.status(404).json({ error: 'Profile edit request not found.' });
      return;
    }

    if (requestRow.status !== 'pending') {
      res.status(409).json({ error: `This profile request is already ${requestRow.status}.` });
      return;
    }

    const changes = requestRow.requestedChanges || {};
    const changedLabels = Object.keys(changes).map((k) => PROFILE_FIELD_LABELS[k] || k);

    if (requestRow.targetType === 'student_parent' && requestRow.studentId && requestRow.parentProfileId) {
      const validated = parentProfileChangesSchema.safeParse(changes);
      if (!validated.success) {
        res.status(400).json({ error: 'Stored change request contains invalid field values.' });
        return;
      }
      const c = validated.data;

      // Check email uniqueness if parentEmail changed
      if (c.parentEmail) {
        const normalizedEmail = c.parentEmail.toLowerCase();
        const [parentRow] = await db
          .select({ userId: parentProfiles.userId })
          .from(parentProfiles)
          .where(eq(parentProfiles.id, requestRow.parentProfileId))
          .limit(1);

        if (parentRow) {
          const [conflict] = await db
            .select({ id: users.id })
            .from(users)
            .where(and(eq(users.email, normalizedEmail), ne(users.id, parentRow.userId)))
            .limit(1);
          if (conflict) {
            res.status(409).json({
              error: `Cannot approve: Email ${normalizedEmail} is already registered to another account.`,
            });
            return;
          }
        }
      }

      await db.transaction(async (tx) => {
        const studentPatch: Partial<typeof students.$inferInsert> = {};
        if (c.studentFullName !== undefined) studentPatch.fullName = c.studentFullName;
        if (c.dateOfBirth !== undefined) studentPatch.dateOfBirth = c.dateOfBirth;
        if (c.gender !== undefined) studentPatch.gender = c.gender;
        if (c.bloodGroup !== undefined) studentPatch.bloodGroup = c.bloodGroup || null;
        if (c.address !== undefined) studentPatch.address = c.address;
        if (c.emergencyContact !== undefined) studentPatch.emergencyContact = c.emergencyContact || null;

        if (Object.keys(studentPatch).length > 0) {
          await tx
            .update(students)
            .set({ ...studentPatch, updatedAt: new Date() })
            .where(and(eq(students.id, requestRow.studentId!), eq(students.schoolId, schoolId)));
        }

        const parentPatch: Partial<typeof parentProfiles.$inferInsert> = {};
        if (c.parentFullName !== undefined) parentPatch.fullName = c.parentFullName;
        if (c.parentMobile !== undefined) parentPatch.mobile = c.parentMobile;
        if (c.parentEmail !== undefined) parentPatch.email = c.parentEmail.toLowerCase();
        if (c.parentOccupation !== undefined) parentPatch.occupation = c.parentOccupation || null;
        if (c.address !== undefined) parentPatch.address = c.address;

        let parentUserId: number | null = null;
        const [pRow] = await tx
          .select({ userId: parentProfiles.userId })
          .from(parentProfiles)
          .where(eq(parentProfiles.id, requestRow.parentProfileId!))
          .limit(1);
        parentUserId = pRow?.userId ?? null;

        if (Object.keys(parentPatch).length > 0) {
          await tx
            .update(parentProfiles)
            .set({ ...parentPatch, updatedAt: new Date() })
            .where(and(eq(parentProfiles.id, requestRow.parentProfileId!), eq(parentProfiles.schoolId, schoolId)));
        }

        if (parentUserId) {
          const userPatch: Partial<typeof users.$inferInsert> = {};
          if (c.parentFullName !== undefined) userPatch.fullName = c.parentFullName;
          if (c.parentMobile !== undefined) userPatch.mobile = c.parentMobile;
          if (c.parentEmail !== undefined) userPatch.email = c.parentEmail.toLowerCase();
          if (Object.keys(userPatch).length > 0) {
            await tx
              .update(users)
              .set({ ...userPatch, updatedAt: new Date() })
              .where(eq(users.id, parentUserId));
          }
        }

        await tx
          .update(profileChangeRequests)
          .set({
            status: 'approved',
            reviewNote,
            reviewedByUserId: req.auth!.userId,
            reviewedAt: new Date(),
          })
          .where(eq(profileChangeRequests.id, id));
      });
    } else if (requestRow.targetType === 'faculty' && requestRow.facultyProfileId) {
      const validated = facultyProfileChangesSchema.safeParse(changes);
      if (!validated.success) {
        res.status(400).json({ error: 'Stored faculty change request contains invalid field values.' });
        return;
      }
      const c = validated.data;

      const [facRow] = await db
        .select({ userId: facultyProfiles.userId })
        .from(facultyProfiles)
        .where(and(eq(facultyProfiles.id, requestRow.facultyProfileId), eq(facultyProfiles.schoolId, schoolId)))
        .limit(1);

      if (!facRow) {
        res.status(404).json({ error: 'Target faculty profile not found.' });
        return;
      }

      if (c.email) {
        const normalizedEmail = c.email.toLowerCase();
        const [conflict] = await db
          .select({ id: users.id })
          .from(users)
          .where(and(eq(users.email, normalizedEmail), ne(users.id, facRow.userId)))
          .limit(1);
        if (conflict) {
          res.status(409).json({
            error: `Cannot approve: Email ${normalizedEmail} is already used by another account.`,
          });
          return;
        }
      }

      await db.transaction(async (tx) => {
        const facPatch: Partial<typeof facultyProfiles.$inferInsert> = {};
        if (c.phone !== undefined) facPatch.phone = c.phone;
        if (c.department !== undefined) facPatch.department = c.department;
        if (c.qualification !== undefined) facPatch.qualification = c.qualification;
        if (c.designation !== undefined) facPatch.designation = c.designation;
        if (c.address !== undefined) facPatch.address = c.address || null;

        if (Object.keys(facPatch).length > 0) {
          await tx
            .update(facultyProfiles)
            .set({ ...facPatch, updatedAt: new Date() })
            .where(eq(facultyProfiles.id, requestRow.facultyProfileId!));
        }

        const userPatch: Partial<typeof users.$inferInsert> = {};
        if (c.fullName !== undefined) userPatch.fullName = c.fullName;
        if (c.phone !== undefined) userPatch.mobile = c.phone;
        if (c.email !== undefined) userPatch.email = c.email.toLowerCase();
        if (Object.keys(userPatch).length > 0) {
          await tx
            .update(users)
            .set({ ...userPatch, updatedAt: new Date() })
            .where(eq(users.id, facRow.userId));
        }

        await tx
          .update(profileChangeRequests)
          .set({
            status: 'approved',
            reviewNote,
            reviewedByUserId: req.auth!.userId,
            reviewedAt: new Date(),
          })
          .where(eq(profileChangeRequests.id, id));
      });
    } else {
      res.status(400).json({ error: 'Unsupported profile change request target.' });
      return;
    }

    // Notify requester in-app
    await db.insert(notifications).values({
      schoolId,
      recipientUserId: requestRow.requesterUserId,
      studentId: requestRow.studentId,
      type: 'profile_change_approved',
      title: 'Profile Update Approved by School Admin',
      body: `Your requested profile updates (${changedLabels.join(', ')}) have been approved by ${req.auth!.fullName} and applied to your account.${reviewNote ? ` Note: ${reviewNote}` : ''}`,
    });

    await logAudit(
      req,
      'PROFILE_CHANGE_APPROVED',
      requestRow.targetType === 'student_parent' ? 'student' : 'faculty',
      String(requestRow.studentId ?? requestRow.facultyProfileId ?? id),
      `Admin ${req.auth!.fullName} approved profile update request #${id} (${changedLabels.join(', ')}).`,
    );

    res.json({
      ok: true,
      message: 'Profile changes approved and applied live! Requester notified in-app.',
    });
  } catch (error) {
    console.error('Approve profile change request failed:', error);
    res.status(500).json({ error: 'Unable to approve profile change request.' });
  }
});

// --- ADMIN REJECT PROFILE CHANGE REQUEST ---
profileRequestsRouter.post('/:id/reject', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid profile request ID.' });
      return;
    }
    const parsed = reviewDecisionSchema.safeParse(req.body ?? {});
    const reviewNote =
      (parsed.success ? parsed.data.reviewNote?.trim() : '') ||
      'Requested profile details could not be verified. Please contact the school office.';

    const schoolId = req.auth!.schoolId;
    const [existing] = await db
      .select()
      .from(profileChangeRequests)
      .where(and(eq(profileChangeRequests.id, id), eq(profileChangeRequests.schoolId, schoolId)))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Profile edit request not found.' });
      return;
    }

    if (existing.status !== 'pending') {
      res.status(409).json({ error: `This profile request is already ${existing.status}.` });
      return;
    }

    await db
      .update(profileChangeRequests)
      .set({
        status: 'rejected',
        reviewNote,
        reviewedByUserId: req.auth!.userId,
        reviewedAt: new Date(),
      })
      .where(eq(profileChangeRequests.id, id));

    await db.insert(notifications).values({
      schoolId,
      recipientUserId: existing.requesterUserId,
      studentId: existing.studentId,
      type: 'profile_change_rejected',
      title: 'Profile Edit Request Not Approved',
      body: `Your profile correction request was declined by ${req.auth!.fullName}. Reason: ${reviewNote}`,
    });

    await logAudit(
      req,
      'PROFILE_CHANGE_REJECTED',
      existing.targetType === 'student_parent' ? 'student' : 'faculty',
      String(existing.studentId ?? existing.facultyProfileId ?? id),
      `Admin ${req.auth!.fullName} rejected profile update request #${id}: ${reviewNote}`,
    );

    res.json({
      ok: true,
      message: 'Profile edit request rejected and user notified in-app.',
    });
  } catch (error) {
    console.error('Reject profile change request failed:', error);
    res.status(500).json({ error: 'Unable to reject profile change request.' });
  }
});
