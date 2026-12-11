import { Router } from 'express';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  academicSessions,
  classes,
  facultyAttendance,
  facultyProfiles,
  notifications,
  parentProfiles,
  schools,
  sections,
  studentAttendance,
  studentEnrollments,
  studentParentLinks,
  students,
  users,
} from '../../db/schema.ts';
import { logAudit, requireAuth, requireRole, type AuthRequest } from '../../middleware/auth.ts';
import {
  canFacultyAccessSection,
  canParentAccessStudent,
  computeAttendanceSummary,
  evaluateFacultyCheckInStatus,
  getTodayIsoDate,
  type AttendanceStatus,
} from '../../lib/schoolLogic.ts';

export const attendanceRouter = Router();

// GET /api/attendance/students?sectionId=&date=&studentId=
attendanceRouter.get('/students', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = req.auth!.schoolId;
    const sectionId = req.query.sectionId ? Number(req.query.sectionId) : null;
    const studentId = req.query.studentId ? Number(req.query.studentId) : null;
    const date = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
      ? req.query.date
      : getTodayIsoDate();

    if (
      sectionId &&
      req.auth!.role === 'faculty' &&
      !canFacultyAccessSection('faculty', req.auth!.assignedSectionIds, sectionId)
    ) {
      res.status(403).json({ error: 'Forbidden: You can only view attendance for your assigned sections.' });
      return;
    }

    if (
      studentId &&
      req.auth!.role === 'parent' &&
      !canParentAccessStudent('parent', req.auth!.linkedStudentIds, studentId)
    ) {
      res.status(403).json({ error: 'Forbidden: You can only view attendance for your linked children.' });
      return;
    }

    const [allAtt, allStudents, allEnrollments, allClasses, allSections, allUsers] = await Promise.all([
      db
        .select()
        .from(studentAttendance)
        .where(eq(studentAttendance.schoolId, schoolId))
        .orderBy(desc(studentAttendance.attendanceDate)),
      db.select().from(students).where(eq(students.schoolId, schoolId)),
      db.select().from(studentEnrollments).where(eq(studentEnrollments.schoolId, schoolId)),
      db.select().from(classes).where(eq(classes.schoolId, schoolId)),
      db.select().from(sections).where(eq(sections.schoolId, schoolId)),
      db.select({ id: users.id, fullName: users.fullName }).from(users).where(eq(users.schoolId, schoolId)),
    ]);

    const studentMap = new Map(allStudents.map((s) => [s.id, s]));
    const classMap = new Map(allClasses.map((c) => [c.id, c]));
    const sectionMap = new Map(allSections.map((s) => [s.id, s]));
    const userMap = new Map(allUsers.map((u) => [u.id, u.fullName]));

    const visibleAtt = allAtt.filter((a) => {
      if (req.auth!.role === 'faculty' && !req.auth!.assignedSectionIds.includes(a.sectionId)) return false;
      if (req.auth!.role === 'parent' && !req.auth!.linkedStudentIds.includes(a.studentId)) return false;
      if (sectionId && a.sectionId !== sectionId) return false;
      if (studentId && a.studentId !== studentId) return false;
      return true;
    });

    const dateRecords = visibleAtt
      .filter((a) => a.attendanceDate === date)
      .map((a) => ({
        ...a,
        studentName: studentMap.get(a.studentId)?.fullName ?? 'Student',
        studentCode: studentMap.get(a.studentId)?.studentCode ?? '',
        photoUrl: studentMap.get(a.studentId)?.photoUrl ?? null,
        className: classMap.get(a.classId)?.name ?? '',
        sectionName: sectionMap.get(a.sectionId)?.name ?? '',
        markedByName: userMap.get(a.markedByUserId) ?? 'Staff',
        editedByName: a.editedByUserId ? userMap.get(a.editedByUserId) ?? 'Staff' : null,
      }));

    // Build section roster if sectionId is provided (so faculty can mark unmarked students too)
    let roster: Array<{
      studentId: number;
      studentCode: string;
      fullName: string;
      photoUrl: string | null;
      rollNumber: number;
      status: AttendanceStatus;
      remarks: string;
      alreadyMarked: boolean;
    }> = [];

    if (sectionId) {
      const sectionEnrolls = allEnrollments
        .filter((e) => e.sectionId === sectionId)
        .sort((a, b) => a.rollNumber - b.rollNumber);
      const markedMap = new Map(dateRecords.map((r) => [r.studentId, r]));

      roster = sectionEnrolls.map((e) => {
        const st = studentMap.get(e.studentId);
        const existing = markedMap.get(e.studentId);
        return {
          studentId: e.studentId,
          studentCode: st?.studentCode ?? '',
          fullName: st?.fullName ?? 'Student',
          photoUrl: st?.photoUrl ?? null,
          rollNumber: e.rollNumber,
          status: (existing?.status as AttendanceStatus) || 'present',
          remarks: existing?.remarks || '',
          alreadyMarked: Boolean(existing),
        };
      });
    }

    const summary = computeAttendanceSummary(dateRecords.map((r) => r.status as AttendanceStatus));
    const overallSummary = computeAttendanceSummary(visibleAtt.map((r) => r.status as AttendanceStatus));

    res.json({
      date,
      summary,
      overallSummary,
      records: dateRecords,
      history: visibleAtt.slice(0, 60).map((a) => ({
        ...a,
        studentName: studentMap.get(a.studentId)?.fullName ?? 'Student',
        className: classMap.get(a.classId)?.name ?? '',
        sectionName: sectionMap.get(a.sectionId)?.name ?? '',
        markedByName: userMap.get(a.markedByUserId) ?? 'Staff',
      })),
      roster,
    });
  } catch (error) {
    console.error('Get student attendance failed:', error);
    res.status(500).json({ error: 'Unable to load attendance records.' });
  }
});

const bulkAttendanceSchema = z.object({
  sectionId: z.number().int().positive(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  entries: z
    .array(
      z.object({
        studentId: z.number().int().positive(),
        status: z.enum(['present', 'absent', 'leave']),
        remarks: z.string().max(150).optional(),
      }),
    )
    .min(1),
});

attendanceRouter.post(
  '/students/bulk',
  requireAuth,
  requireRole('admin', 'faculty'),
  async (req: AuthRequest, res) => {
    try {
      const parsed = bulkAttendanceSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Provide section, valid date, and attendance entries.' });
        return;
      }

      const { sectionId, date, entries } = parsed.data;
      if (!canFacultyAccessSection(req.auth!.role, req.auth!.assignedSectionIds, sectionId)) {
        res.status(403).json({ error: 'Forbidden: You are not assigned to this section.' });
        return;
      }

      const schoolId = req.auth!.schoolId;
      const [sec] = await db.select().from(sections).where(eq(sections.id, sectionId)).limit(1);
      if (!sec) {
        res.status(404).json({ error: 'Section not found.' });
        return;
      }

      const [session] = await db
        .select()
        .from(academicSessions)
        .where(and(eq(academicSessions.schoolId, schoolId), eq(academicSessions.isCurrent, true)))
        .limit(1);

      if (!session) {
        res.status(400).json({ error: 'No active academic session.' });
        return;
      }

      const existingRows = await db
        .select()
        .from(studentAttendance)
        .where(
          and(
            eq(studentAttendance.sectionId, sectionId),
            eq(studentAttendance.attendanceDate, date),
          ),
        );
      const existingByStudent = new Map(existingRows.map((r) => [r.studentId, r]));

      let createdCount = 0;
      let updatedCount = 0;
      const studentIds = entries.map((e) => e.studentId);

      // Verify every submitted student is actually enrolled in this section
      const sectionEnrollments = await db
        .select({ studentId: studentEnrollments.studentId })
        .from(studentEnrollments)
        .where(and(eq(studentEnrollments.sectionId, sectionId), eq(studentEnrollments.schoolId, schoolId)));
      const enrolledSet = new Set(sectionEnrollments.map((e) => e.studentId));
      if (studentIds.some((sid) => !enrolledSet.has(sid))) {
        res.status(403).json({
          error: 'Forbidden: One or more students do not belong to your assigned section.',
        });
        return;
      }

      // Load student names + parent user IDs for parent notifications
      const [studentRows, links] = await Promise.all([
        db.select().from(students).where(inArray(students.id, studentIds)),
        db.select().from(studentParentLinks).where(inArray(studentParentLinks.studentId, studentIds)),
      ]);
      const studentMap = new Map(studentRows.map((s) => [s.id, s]));
      const parentIds = Array.from(new Set(links.map((l) => l.parentId)));
      const parentRows = parentIds.length
        ? await db.select().from(parentProfiles).where(inArray(parentProfiles.id, parentIds))
        : [];
      const parentById = new Map(parentRows.map((p) => [p.id, p]));

      for (const entry of entries) {
        const existing = existingByStudent.get(entry.studentId);
        if (existing) {
          await db
            .update(studentAttendance)
            .set({
              status: entry.status,
              remarks: entry.remarks || null,
              editedByUserId: req.auth!.userId,
              editedAt: new Date(),
            })
            .where(eq(studentAttendance.id, existing.id));
          updatedCount++;
        } else {
          await db.insert(studentAttendance).values({
            schoolId,
            academicSessionId: session.id,
            studentId: entry.studentId,
            classId: sec.classId,
            sectionId,
            attendanceDate: date,
            status: entry.status,
            remarks: entry.remarks || null,
            markedByUserId: req.auth!.userId,
          });
          createdCount++;
        }

        // Notify linked parents (never the student)
        const stLinks = links.filter((l) => l.studentId === entry.studentId);
        const stName = studentMap.get(entry.studentId)?.fullName ?? 'Your child';
        for (const l of stLinks) {
          const parent = parentById.get(l.parentId);
          if (!parent) continue;
          const isAbsent = entry.status === 'absent';
          await db.insert(notifications).values({
            schoolId,
            recipientUserId: parent.userId,
            studentId: entry.studentId,
            type: isAbsent ? 'attendance_absent' : 'attendance_marked',
            title: isAbsent
              ? `Absence Alert — ${stName}`
              : `Attendance Recorded (${entry.status.toUpperCase()}) — ${stName}`,
            body: `${stName} was marked ${entry.status} on ${date} by ${req.auth!.fullName}.${entry.remarks ? ` Note: ${entry.remarks}` : ''}`,
          });
        }
      }

      await logAudit(
        req,
        updatedCount > 0 ? 'ATTENDANCE_EDITED' : 'ATTENDANCE_SUBMITTED',
        'student_attendance',
        `${sectionId}:${date}`,
        `Recorded attendance for Section ${sec.name} on ${date} (${createdCount} new, ${updatedCount} updated).`,
      );

      res.json({
        ok: true,
        date,
        createdCount,
        updatedCount,
        message: `Attendance saved for ${entries.length} students. Linked parents have been notified.`,
      });
    } catch (error) {
      console.error('Submit bulk attendance failed:', error);
      res.status(500).json({ error: 'Could not save attendance register.' });
    }
  },
);

// --- FACULTY OWN ATTENDANCE ---
attendanceRouter.get('/faculty', requireAuth, requireRole('admin', 'faculty'), async (req: AuthRequest, res) => {
  try {
    const schoolId = req.auth!.schoolId;
    const today = getTodayIsoDate();

    const [rows, profiles, allUsers, schoolRows] = await Promise.all([
      db
        .select()
        .from(facultyAttendance)
        .where(eq(facultyAttendance.schoolId, schoolId))
        .orderBy(desc(facultyAttendance.attendanceDate)),
      db.select().from(facultyProfiles).where(eq(facultyProfiles.schoolId, schoolId)),
      db.select({ id: users.id, fullName: users.fullName }).from(users).where(eq(users.schoolId, schoolId)),
      db.select().from(schools).where(eq(schools.id, schoolId)).limit(1),
    ]);

    const userMap = new Map(allUsers.map((u) => [u.id, u.fullName]));
    const profMap = new Map(
      profiles.map((p) => [p.id, { code: p.facultyCode, fullName: userMap.get(p.userId) ?? p.facultyCode, department: p.department }]),
    );

    const visible =
      req.auth!.role === 'faculty'
        ? rows.filter((r) => r.facultyId === req.auth!.facultyProfileId)
        : rows;

    const enriched = visible.map((r) => ({
      ...r,
      facultyName: profMap.get(r.facultyId)?.fullName ?? 'Faculty',
      facultyCode: profMap.get(r.facultyId)?.code ?? '',
      department: profMap.get(r.facultyId)?.department ?? '',
    }));

    const todayOwn =
      req.auth!.role === 'faculty'
        ? enriched.find((r) => r.attendanceDate === today) ?? null
        : null;

    res.json({
      today,
      cutoffTime: schoolRows[0]?.facultyCheckInCutoff ?? '08:15',
      method: schoolRows[0]?.facultyAttendanceMethod ?? 'app_verified',
      todayOwn,
      records: enriched.slice(0, 60),
    });
  } catch (error) {
    console.error('Get faculty attendance failed:', error);
    res.status(500).json({ error: 'Unable to load faculty attendance.' });
  }
});

attendanceRouter.post('/faculty/check-in', requireAuth, requireRole('faculty'), async (req: AuthRequest, res) => {
  try {
    if (!req.auth!.facultyProfileId) {
      res.status(400).json({ error: 'Faculty profile not linked.' });
      return;
    }

    const schoolId = req.auth!.schoolId;
    const today = getTodayIsoDate();
    const [school] = await db.select().from(schools).where(eq(schools.id, schoolId)).limit(1);

    const [existing] = await db
      .select()
      .from(facultyAttendance)
      .where(
        and(
          eq(facultyAttendance.facultyId, req.auth!.facultyProfileId),
          eq(facultyAttendance.attendanceDate, today),
        ),
      )
      .limit(1);

    if (existing) {
      res.status(409).json({ error: `Already checked in today at ${existing.checkInTime}.`, record: existing });
      return;
    }

    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const status = evaluateFacultyCheckInStatus(timeStr, school?.facultyCheckInCutoff ?? '08:15');

    const [created] = await db
      .insert(facultyAttendance)
      .values({
        schoolId,
        facultyId: req.auth!.facultyProfileId,
        attendanceDate: today,
        status,
        checkInTime: timeStr,
        method: school?.facultyAttendanceMethod ?? 'app_verified',
      })
      .returning();

    await logAudit(
      req,
      'FACULTY_CHECK_IN',
      'faculty_attendance',
      String(created.id),
      `${req.auth!.fullName} checked in at ${timeStr} (${status}).`,
    );

    res.status(201).json({ record: created });
  } catch (error) {
    console.error('Faculty check-in failed:', error);
    res.status(500).json({ error: 'Unable to record check-in.' });
  }
});

attendanceRouter.post('/faculty/check-out', requireAuth, requireRole('faculty'), async (req: AuthRequest, res) => {
  try {
    if (!req.auth!.facultyProfileId) {
      res.status(400).json({ error: 'Faculty profile not linked.' });
      return;
    }

    const today = getTodayIsoDate();
    const [existing] = await db
      .select()
      .from(facultyAttendance)
      .where(
        and(
          eq(facultyAttendance.facultyId, req.auth!.facultyProfileId),
          eq(facultyAttendance.attendanceDate, today),
        ),
      )
      .limit(1);

    if (!existing) {
      res.status(400).json({ error: 'You must check in before checking out.' });
      return;
    }

    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    const [updated] = await db
      .update(facultyAttendance)
      .set({ checkOutTime: timeStr, updatedAt: new Date() })
      .where(eq(facultyAttendance.id, existing.id))
      .returning();

    await logAudit(
      req,
      'FACULTY_CHECK_OUT',
      'faculty_attendance',
      String(updated.id),
      `${req.auth!.fullName} checked out at ${timeStr}.`,
    );

    res.json({ record: updated });
  } catch (error) {
    console.error('Faculty check-out failed:', error);
    res.status(500).json({ error: 'Unable to record check-out.' });
  }
});
