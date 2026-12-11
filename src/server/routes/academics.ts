import { Router } from 'express';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  academicSessions,
  announcements,
  classes,
  examinationMarks,
  examinations,
  examinationSubjects,
  facultyAttendance,
  facultyProfiles,
  feePayments,
  homework,
  leaveRequests,
  notifications,
  parentProfiles,
  reportCards,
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
  computeGradeAndGpa,
  formatCsvReport,
  getTodayIsoDate,
  type AttendanceStatus,
} from '../../lib/schoolLogic.ts';

export const examinationsRouter = Router();
export const academicsRouter = Router();
export const announcementsRouter = Router();
export const notificationsRouter = Router();
export const parentsRouter = Router();
export const reportsRouter = Router();

// --- EXAMINATIONS & REPORT CARDS ---
examinationsRouter.get('/', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = req.auth!.schoolId;
    const studentIdFilter = req.query.studentId ? Number(req.query.studentId) : null;

    const [allExams, allExamSubj, allMarks, allReports, allClasses, allSubjects, allStudents, allEnrollments] =
      await Promise.all([
        db
          .select()
          .from(examinations)
          .where(eq(examinations.schoolId, schoolId))
          .orderBy(desc(examinations.startDate)),
        db.select().from(examinationSubjects),
        db.select().from(examinationMarks),
        db.select().from(reportCards),
        db.select().from(classes).where(eq(classes.schoolId, schoolId)),
        db.select().from(subjects).where(eq(subjects.schoolId, schoolId)),
        db.select().from(students).where(eq(students.schoolId, schoolId)),
        db.select().from(studentEnrollments).where(eq(studentEnrollments.schoolId, schoolId)),
      ]);

    const classMap = new Map(allClasses.map((c) => [c.id, c.name]));
    const subjectMap = new Map(allSubjects.map((s) => [s.id, s]));
    const studentMap = new Map(allStudents.map((s) => [s.id, s]));

    // Strict role scoping for examinations & report cards
    let allowedClassIds: Set<number> | null = null;
    let allowedStudentIds: Set<number> | null = null;

    if (req.auth!.role === 'faculty') {
      const assignedSecSet = new Set(req.auth!.assignedSectionIds);
      const assignedSectionRows =
        assignedSecSet.size > 0
          ? await db.select().from(sections).where(eq(sections.schoolId, schoolId))
          : [];
      allowedClassIds = new Set(
        assignedSectionRows.filter((s) => assignedSecSet.has(s.id)).map((s) => s.classId),
      );
      allowedStudentIds = new Set(
        allEnrollments.filter((e) => assignedSecSet.has(e.sectionId)).map((e) => e.studentId),
      );
    } else if (req.auth!.role === 'parent') {
      const myStudentIds = new Set(req.auth!.linkedStudentIds);
      allowedStudentIds = myStudentIds;
      allowedClassIds = new Set(
        allEnrollments.filter((e) => myStudentIds.has(e.studentId)).map((e) => e.classId),
      );
    }

    const filteredExams = allExams.filter((exam) => {
      if (allowedClassIds && !allowedClassIds.has(exam.classId)) return false;
      return true;
    });

    const visibleExams = filteredExams.map((exam) => {
      const examSubjs = allExamSubj
        .filter((es) => es.examinationId === exam.id)
        .map((es) => ({
          ...es,
          subjectName: subjectMap.get(es.subjectId)?.name ?? 'Subject',
          subjectCode: subjectMap.get(es.subjectId)?.code ?? '',
        }));

      const examReports = allReports
        .filter((rc) => {
          if (rc.examinationId !== exam.id) return false;
          if (req.auth!.role === 'parent') {
            if (!exam.isPublished) return false;
            if (!req.auth!.linkedStudentIds.includes(rc.studentId)) return false;
          } else if (allowedStudentIds && !allowedStudentIds.has(rc.studentId)) {
            return false;
          }
          if (studentIdFilter && rc.studentId !== studentIdFilter) return false;
          return true;
        })
        .map((rc) => ({
          ...rc,
          studentName: studentMap.get(rc.studentId)?.fullName ?? 'Student',
          studentCode: studentMap.get(rc.studentId)?.studentCode ?? '',
          subjectMarks: allMarks
            .filter((m) => m.examinationId === exam.id && m.studentId === rc.studentId)
            .map((m) => ({
              subjectId: m.subjectId,
              subjectName: subjectMap.get(m.subjectId)?.name ?? 'Subject',
              marksObtained: Number(m.marksObtained),
              maxMarks: m.maxMarks,
              grade: m.grade,
              remarks: m.remarks,
            })),
        }));

      const rawMarks =
        req.auth!.role === 'parent'
          ? []
          : allMarks.filter(
              (m) =>
                m.examinationId === exam.id &&
                (!allowedStudentIds || allowedStudentIds.has(m.studentId)),
            );

      return {
        ...exam,
        className: classMap.get(exam.classId) ?? 'Class',
        subjects: examSubjs,
        reportCards: examReports,
        marksCount: rawMarks.length,
      };
    });

    res.json({ examinations: visibleExams });
  } catch (error) {
    console.error('Get examinations failed:', error);
    res.status(500).json({ error: 'Unable to load examinations.' });
  }
});

const createExamSchema = z.object({
  classId: z.number().int().positive(),
  name: z.string().trim().min(3).max(100),
  term: z.string().trim().min(2).max(40),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  subjectIds: z.array(z.number().int().positive()).min(1),
  maxMarks: z.number().int().min(10).max(500).optional(),
});

examinationsRouter.post('/', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const parsed = createExamSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide examination name, class, dates, and at least one subject.' });
      return;
    }

    const schoolId = req.auth!.schoolId;
    const [session] = await db
      .select()
      .from(academicSessions)
      .where(and(eq(academicSessions.schoolId, schoolId), eq(academicSessions.isCurrent, true)))
      .limit(1);

    const [exam] = await db
      .insert(examinations)
      .values({
        schoolId,
        academicSessionId: session.id,
        classId: parsed.data.classId,
        name: parsed.data.name,
        term: parsed.data.term,
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate,
        isPublished: false,
      })
      .returning();

    for (const sId of parsed.data.subjectIds) {
      await db.insert(examinationSubjects).values({
        examinationId: exam.id,
        subjectId: sId,
        examDate: parsed.data.startDate,
        maxMarks: parsed.data.maxMarks ?? 100,
        passingMarks: Math.round((parsed.data.maxMarks ?? 100) * 0.35),
      });
    }

    await logAudit(req, 'EXAM_CREATED', 'examination', String(exam.id), `Created examination "${exam.name}".`);
    res.status(201).json({ examination: exam });
  } catch (error) {
    console.error('Create exam failed:', error);
    res.status(500).json({ error: 'Unable to create examination.' });
  }
});

const enterMarksSchema = z.object({
  subjectId: z.number().int().positive(),
  entries: z
    .array(
      z.object({
        studentId: z.number().int().positive(),
        marksObtained: z.number().min(0).max(500),
      }),
    )
    .min(1),
});

examinationsRouter.post(
  '/:id/marks',
  requireAuth,
  requireRole('admin', 'faculty'),
  async (req: AuthRequest, res) => {
    try {
      const examId = Number(req.params.id);
      const parsed = enterMarksSchema.safeParse(req.body);
      if (!Number.isInteger(examId) || !parsed.success) {
        res.status(400).json({ error: 'Provide valid subject and student marks.' });
        return;
      }

      const [examSubject] = await db
        .select()
        .from(examinationSubjects)
        .where(
          and(
            eq(examinationSubjects.examinationId, examId),
            eq(examinationSubjects.subjectId, parsed.data.subjectId),
          ),
        )
        .limit(1);

      const maxMarks = examSubject?.maxMarks ?? 100;

      // Verify section authorization for faculty
      if (req.auth!.role === 'faculty') {
        const studentIds = parsed.data.entries.map((e) => e.studentId);
        const enrolls = await db
          .select()
          .from(studentEnrollments)
          .where(inArray(studentEnrollments.studentId, studentIds));
        const unauthorized = enrolls.some(
          (e) => !canFacultyAccessSection('faculty', req.auth!.assignedSectionIds, e.sectionId),
        );
        if (unauthorized) {
          res.status(403).json({ error: 'Forbidden: One or more students are outside your assigned sections.' });
          return;
        }
      }

      for (const entry of parsed.data.entries) {
        const clamped = Math.min(maxMarks, Math.max(0, entry.marksObtained));
        const pct = (clamped / maxMarks) * 100;
        const g = computeGradeAndGpa(pct);

        await db
          .insert(examinationMarks)
          .values({
            examinationId: examId,
            subjectId: parsed.data.subjectId,
            studentId: entry.studentId,
            marksObtained: clamped.toFixed(2),
            maxMarks,
            grade: g.grade,
            remarks: g.remarks,
            enteredByUserId: req.auth!.userId,
          })
          .onConflictDoUpdate({
            target: [examinationMarks.examinationId, examinationMarks.subjectId, examinationMarks.studentId],
            set: {
              marksObtained: clamped.toFixed(2),
              grade: g.grade,
              remarks: g.remarks,
              enteredByUserId: req.auth!.userId,
              updatedAt: new Date(),
            },
          });
      }

      // Recalculate Report Cards for all students with marks in this examination
      const allExamMarks = await db
        .select()
        .from(examinationMarks)
        .where(eq(examinationMarks.examinationId, examId));

      const byStudent = new Map<number, { obtained: number; max: number }>();
      for (const m of allExamMarks) {
        const cur = byStudent.get(m.studentId) || { obtained: 0, max: 0 };
        cur.obtained += Number(m.marksObtained);
        cur.max += m.maxMarks;
        byStudent.set(m.studentId, cur);
      }

      const ranked = Array.from(byStudent.entries())
        .map(([studentId, totals]) => ({
          studentId,
          obtained: totals.obtained,
          max: totals.max,
          pct: totals.max > 0 ? (totals.obtained / totals.max) * 100 : 0,
        }))
        .sort((a, b) => b.pct - a.pct);

      for (let i = 0; i < ranked.length; i++) {
        const item = ranked[i];
        const overall = computeGradeAndGpa(item.pct);
        await db
          .insert(reportCards)
          .values({
            examinationId: examId,
            studentId: item.studentId,
            totalObtained: item.obtained.toFixed(2),
            totalMax: item.max,
            percentage: item.pct.toFixed(2),
            overallGrade: overall.grade,
            gpa: overall.gpa.toFixed(2),
            rankInSection: i + 1,
            teacherRemarks: overall.remarks,
          })
          .onConflictDoUpdate({
            target: [reportCards.examinationId, reportCards.studentId],
            set: {
              totalObtained: item.obtained.toFixed(2),
              totalMax: item.max,
              percentage: item.pct.toFixed(2),
              overallGrade: overall.grade,
              gpa: overall.gpa.toFixed(2),
              rankInSection: i + 1,
              teacherRemarks: overall.remarks,
              generatedAt: new Date(),
            },
          });
      }

      await logAudit(
        req,
        'EXAM_MARKS_ENTERED',
        'examination',
        String(examId),
        `Recorded marks for ${parsed.data.entries.length} students and updated report cards.`,
      );

      res.json({ ok: true, message: 'Marks saved and report cards recalculated.' });
    } catch (error) {
      console.error('Enter marks failed:', error);
      res.status(500).json({ error: 'Unable to save examination marks.' });
    }
  },
);

examinationsRouter.post('/:id/publish', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const examId = Number(req.params.id);
    const [exam] = await db
      .update(examinations)
      .set({ isPublished: true, publishedAt: new Date() })
      .where(and(eq(examinations.id, examId), eq(examinations.schoolId, req.auth!.schoolId)))
      .returning();

    if (!exam) {
      res.status(404).json({ error: 'Examination not found.' });
      return;
    }

    // Notify all parents of students with report cards in this examination
    const cards = await db.select().from(reportCards).where(eq(reportCards.examinationId, examId));
    const stIds = cards.map((c) => c.studentId);
    if (stIds.length > 0) {
      const [stRows, links] = await Promise.all([
        db.select().from(students).where(inArray(students.id, stIds)),
        db.select().from(studentParentLinks).where(inArray(studentParentLinks.studentId, stIds)),
      ]);
      const stMap = new Map(stRows.map((s) => [s.id, s]));
      const parentIds = Array.from(new Set(links.map((l) => l.parentId)));
      const parents = parentIds.length
        ? await db.select().from(parentProfiles).where(inArray(parentProfiles.id, parentIds))
        : [];
      const parentMap = new Map(parents.map((p) => [p.id, p]));

      for (const card of cards) {
        const stName = stMap.get(card.studentId)?.fullName ?? 'Student';
        const stLinks = links.filter((l) => l.studentId === card.studentId);
        for (const l of stLinks) {
          const parent = parentMap.get(l.parentId);
          if (!parent) continue;
          await db.insert(notifications).values({
            schoolId: req.auth!.schoolId,
            recipientUserId: parent.userId,
            studentId: card.studentId,
            type: 'exam_published',
            title: `${exam.name} Results Published — ${stName}`,
            body: `${stName} scored ${card.percentage}% (Grade ${card.overallGrade}, GPA ${card.gpa}). View the complete report card in Academics.`,
          });
        }
      }
    }

    await logAudit(req, 'EXAM_RESULTS_PUBLISHED', 'examination', String(examId), `Published results for "${exam.name}" to parents.`);
    res.json({ examination: exam, notifiedStudents: stIds.length });
  } catch (error) {
    console.error('Publish exam failed:', error);
    res.status(500).json({ error: 'Unable to publish examination results.' });
  }
});

examinationsRouter.put('/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const examId = Number(req.params.id);
    const parsed = z
      .object({
        name: z.string().trim().min(3).max(100),
        term: z.string().trim().min(2).max(40),
        startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      })
      .safeParse(req.body);
    if (!Number.isInteger(examId) || !parsed.success) {
      res.status(400).json({ error: 'Provide valid examination name, term, and dates.' });
      return;
    }

    const [updated] = await db
      .update(examinations)
      .set(parsed.data)
      .where(and(eq(examinations.id, examId), eq(examinations.schoolId, req.auth!.schoolId)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Examination not found.' });
      return;
    }

    await logAudit(req, 'EXAM_UPDATED', 'examination', String(examId), `Updated examination "${updated.name}".`);
    res.json({ examination: updated });
  } catch (error) {
    console.error('Update exam failed:', error);
    res.status(500).json({ error: 'Unable to update examination.' });
  }
});

examinationsRouter.delete('/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const examId = Number(req.params.id);
    if (!Number.isInteger(examId)) {
      res.status(400).json({ error: 'Invalid examination ID.' });
      return;
    }

    const [deleted] = await db
      .delete(examinations)
      .where(and(eq(examinations.id, examId), eq(examinations.schoolId, req.auth!.schoolId)))
      .returning();

    if (!deleted) {
      res.status(404).json({ error: 'Examination not found.' });
      return;
    }

    await logAudit(req, 'EXAM_DELETED', 'examination', String(examId), `Deleted examination "${deleted.name}".`);
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete exam failed:', error);
    res.status(500).json({ error: 'Unable to delete examination.' });
  }
});

// --- TIMETABLE & HOMEWORK ---
academicsRouter.get('/timetable', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = req.auth!.schoolId;
    const sectionId = req.query.sectionId ? Number(req.query.sectionId) : null;
    const studentId = req.query.studentId ? Number(req.query.studentId) : null;

    let targetSectionIds: number[] | null = sectionId ? [sectionId] : null;
    if (req.auth!.role === 'faculty') {
      if (sectionId && !req.auth!.assignedSectionIds.includes(sectionId)) {
        res.status(403).json({ error: 'Forbidden section timetable access.' });
        return;
      }
      targetSectionIds = sectionId ? [sectionId] : req.auth!.assignedSectionIds;
    } else if (req.auth!.role === 'parent') {
      const ids = studentId
        ? canParentAccessStudent('parent', req.auth!.linkedStudentIds, studentId)
          ? [studentId]
          : []
        : req.auth!.linkedStudentIds;
      const enrolls = ids.length
        ? await db.select().from(studentEnrollments).where(inArray(studentEnrollments.studentId, ids))
        : [];
      targetSectionIds = enrolls.map((e) => e.sectionId);
    }

    const [rows, allSubjects, allSections, allClasses, allFaculty, allUsers] = await Promise.all([
      db.select().from(timetables).where(eq(timetables.schoolId, schoolId)),
      db.select().from(subjects).where(eq(subjects.schoolId, schoolId)),
      db.select().from(sections).where(eq(sections.schoolId, schoolId)),
      db.select().from(classes).where(eq(classes.schoolId, schoolId)),
      db.select().from(facultyProfiles).where(eq(facultyProfiles.schoolId, schoolId)),
      db.select({ id: users.id, fullName: users.fullName }).from(users).where(eq(users.schoolId, schoolId)),
    ]);

    const subjMap = new Map(allSubjects.map((s) => [s.id, s.name]));
    const secMap = new Map(allSections.map((s) => [s.id, s]));
    const clsMap = new Map(allClasses.map((c) => [c.id, c.name]));
    const userMap = new Map(allUsers.map((u) => [u.id, u.fullName]));
    const facMap = new Map(allFaculty.map((f) => [f.id, userMap.get(f.userId) ?? f.facultyCode]));

    const filtered = rows
      .filter((r) => !targetSectionIds || targetSectionIds.includes(r.sectionId))
      .map((r) => {
        const sec = secMap.get(r.sectionId);
        return {
          ...r,
          subjectName: subjMap.get(r.subjectId) ?? 'Subject',
          sectionLabel: sec ? `${clsMap.get(sec.classId) ?? ''} - ${sec.name}` : '',
          facultyName: r.facultyId ? facMap.get(r.facultyId) ?? 'Faculty' : 'TBA',
        };
      })
      .sort((a, b) => a.periodNumber - b.periodNumber);

    res.json({ timetable: filtered });
  } catch (error) {
    console.error('Get timetable failed:', error);
    res.status(500).json({ error: 'Unable to load timetable.' });
  }
});

academicsRouter.get('/homework', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = req.auth!.schoolId;
    const studentId = req.query.studentId ? Number(req.query.studentId) : null;

    let allowedSections: number[] | null = null;
    if (req.auth!.role === 'faculty') {
      allowedSections = req.auth!.assignedSectionIds;
    } else if (req.auth!.role === 'parent') {
      const ids = studentId
        ? canParentAccessStudent('parent', req.auth!.linkedStudentIds, studentId)
          ? [studentId]
          : []
        : req.auth!.linkedStudentIds;
      const enrolls = ids.length
        ? await db.select().from(studentEnrollments).where(inArray(studentEnrollments.studentId, ids))
        : [];
      allowedSections = enrolls.map((e) => e.sectionId);
    }

    const [rows, allSubjects, allSections, allClasses, allFaculty, allUsers] = await Promise.all([
      db.select().from(homework).where(eq(homework.schoolId, schoolId)).orderBy(desc(homework.createdAt)),
      db.select().from(subjects).where(eq(subjects.schoolId, schoolId)),
      db.select().from(sections).where(eq(sections.schoolId, schoolId)),
      db.select().from(classes).where(eq(classes.schoolId, schoolId)),
      db.select().from(facultyProfiles).where(eq(facultyProfiles.schoolId, schoolId)),
      db.select({ id: users.id, fullName: users.fullName }).from(users).where(eq(users.schoolId, schoolId)),
    ]);

    const subjMap = new Map(allSubjects.map((s) => [s.id, s.name]));
    const secMap = new Map(allSections.map((s) => [s.id, s]));
    const clsMap = new Map(allClasses.map((c) => [c.id, c.name]));
    const userMap = new Map(allUsers.map((u) => [u.id, u.fullName]));
    const facMap = new Map(allFaculty.map((f) => [f.id, userMap.get(f.userId) ?? f.facultyCode]));

    res.json({
      homework: rows
        .filter((h) => !allowedSections || allowedSections.includes(h.sectionId))
        .map((h) => {
          const sec = secMap.get(h.sectionId);
          return {
            ...h,
            subjectName: subjMap.get(h.subjectId) ?? 'Subject',
            sectionLabel: sec ? `${clsMap.get(sec.classId) ?? ''} - ${sec.name}` : '',
            facultyName: facMap.get(h.facultyId) ?? 'Faculty',
          };
        }),
    });
  } catch (error) {
    console.error('Get homework failed:', error);
    res.status(500).json({ error: 'Unable to load homework.' });
  }
});

academicsRouter.post('/homework', requireAuth, requireRole('admin', 'faculty'), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        sectionId: z.number().int().positive(),
        subjectId: z.number().int().positive(),
        title: z.string().trim().min(3).max(120),
        description: z.string().trim().min(4).max(500),
        dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'Provide section, subject, title, description, and due date.' });
      return;
    }

    if (!canFacultyAccessSection(req.auth!.role, req.auth!.assignedSectionIds, parsed.data.sectionId)) {
      res.status(403).json({ error: 'Forbidden: You can only assign homework to your assigned sections.' });
      return;
    }

    let facultyId = req.auth!.facultyProfileId;
    if (!facultyId) {
      const [firstFac] = await db.select().from(facultyProfiles).limit(1);
      facultyId = firstFac?.id ?? null;
    }
    if (!facultyId) {
      res.status(400).json({ error: 'No faculty profile available.' });
      return;
    }

    const [created] = await db
      .insert(homework)
      .values({
        schoolId: req.auth!.schoolId,
        sectionId: parsed.data.sectionId,
        subjectId: parsed.data.subjectId,
        facultyId,
        title: parsed.data.title,
        description: parsed.data.description,
        dueDate: parsed.data.dueDate,
      })
      .returning();

    await logAudit(req, 'HOMEWORK_ASSIGNED', 'homework', String(created.id), `Assigned homework "${created.title}" due ${created.dueDate}.`);
    res.status(201).json({ homework: created });
  } catch (error) {
    console.error('Create homework failed:', error);
    res.status(500).json({ error: 'Could not publish homework.' });
  }
});

// --- ANNOUNCEMENTS & DIRECT MESSAGES ---
announcementsRouter.get('/', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = req.auth!.schoolId;
    const [rows, allUsers, allClasses, allSections] = await Promise.all([
      db.select().from(announcements).where(eq(announcements.schoolId, schoolId)).orderBy(desc(announcements.createdAt)),
      db.select({ id: users.id, fullName: users.fullName }).from(users).where(eq(users.schoolId, schoolId)),
      db.select().from(classes).where(eq(classes.schoolId, schoolId)),
      db.select().from(sections).where(eq(sections.schoolId, schoolId)),
    ]);

    const userMap = new Map(allUsers.map((u) => [u.id, u.fullName]));
    const clsMap = new Map(allClasses.map((c) => [c.id, c.name]));
    const secMap = new Map(allSections.map((s) => [s.id, s.name]));

    let parentClassIds: number[] = [];
    let parentSectionIds: number[] = [];
    if (req.auth!.role === 'parent' && req.auth!.linkedStudentIds.length) {
      const enrolls = await db
        .select()
        .from(studentEnrollments)
        .where(inArray(studentEnrollments.studentId, req.auth!.linkedStudentIds));
      parentClassIds = enrolls.map((e) => e.classId);
      parentSectionIds = enrolls.map((e) => e.sectionId);
    }

    const visible = rows.filter((a) => {
      if (req.auth!.role === 'admin') return true;
      if (a.scope === 'all_school') return true;
      if (req.auth!.role === 'faculty') {
        if (a.scope === 'faculty_only') return true;
        if (a.scope === 'section' && a.targetSectionId) return req.auth!.assignedSectionIds.includes(a.targetSectionId);
        if (a.scope === 'class') return true;
        if (a.createdByUserId === req.auth!.userId) return true;
        return false;
      }
      if (req.auth!.role === 'parent') {
        if (a.scope === 'class' && a.targetClassId) return parentClassIds.includes(a.targetClassId);
        if (a.scope === 'section' && a.targetSectionId) return parentSectionIds.includes(a.targetSectionId);
        if (a.scope === 'individual_parent') return a.targetUserId === req.auth!.userId;
        return false;
      }
      return false;
    });

    res.json({
      announcements: visible.map((a) => ({
        ...a,
        authorName: userMap.get(a.createdByUserId) ?? 'School Administration',
        targetLabel:
          a.scope === 'all_school'
            ? 'All School'
            : a.scope === 'faculty_only'
              ? 'Faculty Only'
              : a.scope === 'class'
                ? clsMap.get(a.targetClassId ?? -1) ?? 'Class Notice'
                : a.scope === 'section'
                  ? `${clsMap.get(a.targetClassId ?? -1) ?? ''} - Section ${secMap.get(a.targetSectionId ?? -1) ?? ''}`
                  : 'Direct Parent Notice',
      })),
    });
  } catch (error) {
    console.error('Get announcements failed:', error);
    res.status(500).json({ error: 'Unable to fetch announcements.' });
  }
});

announcementsRouter.post('/', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        title: z.string().trim().min(3).max(120),
        body: z.string().trim().min(4).max(1000),
        scope: z.enum(['all_school', 'class', 'section', 'faculty_only', 'individual_parent']),
        targetClassId: z.number().int().positive().nullable().optional(),
        targetSectionId: z.number().int().positive().nullable().optional(),
        targetUserId: z.number().int().positive().nullable().optional(),
        priority: z.enum(['normal', 'important', 'urgent']).optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid title, message body, and audience scope.' });
      return;
    }

    // Parents can send authorized messages to School Administration (stored as notification to admin)
    if (req.auth!.role === 'parent') {
      const [adminRole] = await db.select().from(users).where(eq(users.loginCode, 'ADM-001')).limit(1);
      if (adminRole) {
        await db.insert(notifications).values({
          schoolId: req.auth!.schoolId,
          recipientUserId: adminRole.id,
          studentId: req.auth!.linkedStudentIds[0] ?? null,
          type: 'message',
          title: `Parent Message from ${req.auth!.fullName}: ${parsed.data.title}`,
          body: parsed.data.body,
        });
      }
      await logAudit(req, 'PARENT_MESSAGE_SENT', 'notification', null, `${req.auth!.fullName} sent message "${parsed.data.title}" to school.`);
      res.status(201).json({ ok: true, message: 'Message delivered to school office & head faculty.' });
      return;
    }

    // Faculty restricted to assigned sections or direct parent message
    if (
      req.auth!.role === 'faculty' &&
      parsed.data.scope === 'section' &&
      parsed.data.targetSectionId &&
      !canFacultyAccessSection('faculty', req.auth!.assignedSectionIds, parsed.data.targetSectionId)
    ) {
      res.status(403).json({ error: 'Forbidden: You can only post notices to your assigned sections.' });
      return;
    }

    const [created] = await db
      .insert(announcements)
      .values({
        schoolId: req.auth!.schoolId,
        title: parsed.data.title,
        body: parsed.data.body,
        scope: parsed.data.scope,
        targetClassId: parsed.data.targetClassId ?? null,
        targetSectionId: parsed.data.targetSectionId ?? null,
        targetUserId: parsed.data.targetUserId ?? null,
        priority: parsed.data.priority ?? 'normal',
        createdByUserId: req.auth!.userId,
      })
      .returning();

    // Fan-out notifications to relevant users
    const allUsers = await db.select().from(users).where(eq(users.schoolId, req.auth!.schoolId));
    let recipientIds: number[] = [];

    if (parsed.data.scope === 'all_school') {
      recipientIds = allUsers.filter((u) => u.id !== req.auth!.userId).map((u) => u.id);
    } else if (parsed.data.scope === 'individual_parent' && parsed.data.targetUserId) {
      recipientIds = [parsed.data.targetUserId];
    } else if (parsed.data.scope === 'section' && parsed.data.targetSectionId) {
      const enrolls = await db
        .select()
        .from(studentEnrollments)
        .where(eq(studentEnrollments.sectionId, parsed.data.targetSectionId));
      const stIds = enrolls.map((e) => e.studentId);
      if (stIds.length) {
        const links = await db.select().from(studentParentLinks).where(inArray(studentParentLinks.studentId, stIds));
        const pIds = Array.from(new Set(links.map((l) => l.parentId)));
        const parents = pIds.length
          ? await db.select().from(parentProfiles).where(inArray(parentProfiles.id, pIds))
          : [];
        recipientIds = parents.map((p) => p.userId);
      }
    } else if (parsed.data.scope === 'class' && parsed.data.targetClassId) {
      const enrolls = await db
        .select()
        .from(studentEnrollments)
        .where(eq(studentEnrollments.classId, parsed.data.targetClassId));
      const stIds = enrolls.map((e) => e.studentId);
      if (stIds.length) {
        const links = await db.select().from(studentParentLinks).where(inArray(studentParentLinks.studentId, stIds));
        const pIds = Array.from(new Set(links.map((l) => l.parentId)));
        const parents = pIds.length
          ? await db.select().from(parentProfiles).where(inArray(parentProfiles.id, pIds))
          : [];
        recipientIds = parents.map((p) => p.userId);
      }
    }

    for (const uid of Array.from(new Set(recipientIds))) {
      await db.insert(notifications).values({
        schoolId: req.auth!.schoolId,
        recipientUserId: uid,
        studentId: null,
        type: 'notice',
        title: parsed.data.title,
        body: parsed.data.body,
      });
    }

    await logAudit(
      req,
      'ANNOUNCEMENT_PUBLISHED',
      'announcement',
      String(created.id),
      `Published ${parsed.data.scope} notice "${created.title}" to ${recipientIds.length} recipients.`,
    );

    res.status(201).json({ announcement: created, notifiedCount: recipientIds.length });
  } catch (error) {
    console.error('Create announcement failed:', error);
    res.status(500).json({ error: 'Unable to publish notice.' });
  }
});

announcementsRouter.put('/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const parsed = z
      .object({
        title: z.string().trim().min(3).max(120),
        body: z.string().trim().min(4).max(1000),
        priority: z.enum(['normal', 'important', 'urgent']).optional(),
      })
      .safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Provide a valid announcement title and message.' });
      return;
    }

    const [updated] = await db
      .update(announcements)
      .set({
        title: parsed.data.title,
        body: parsed.data.body,
        ...(parsed.data.priority ? { priority: parsed.data.priority } : {}),
      })
      .where(and(eq(announcements.id, id), eq(announcements.schoolId, req.auth!.schoolId)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Announcement not found.' });
      return;
    }

    await logAudit(req, 'ANNOUNCEMENT_UPDATED', 'announcement', String(id), `Updated notice "${updated.title}".`);
    res.json({ announcement: updated });
  } catch (error) {
    console.error('Update announcement failed:', error);
    res.status(500).json({ error: 'Unable to update announcement.' });
  }
});

announcementsRouter.delete('/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid announcement ID.' });
      return;
    }

    const [deleted] = await db
      .delete(announcements)
      .where(and(eq(announcements.id, id), eq(announcements.schoolId, req.auth!.schoolId)))
      .returning();

    if (!deleted) {
      res.status(404).json({ error: 'Announcement not found.' });
      return;
    }

    await logAudit(req, 'ANNOUNCEMENT_DELETED', 'announcement', String(id), `Deleted notice "${deleted.title}".`);
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete announcement failed:', error);
    res.status(500).json({ error: 'Unable to delete announcement.' });
  }
});

// --- NOTIFICATIONS ---
notificationsRouter.get('/', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.recipientUserId, req.auth!.userId))
      .orderBy(desc(notifications.createdAt))
      .limit(60);

    // For parent/student sessions, isolate notifications strictly to the single logged-in student (plus general notices)
    const visibleRows =
      req.auth!.role === 'parent'
        ? rows.filter((n) => n.studentId === null || req.auth!.linkedStudentIds.includes(n.studentId))
        : rows;

    res.json({
      notifications: visibleRows,
      unreadCount: visibleRows.filter((n) => !n.isRead).length,
    });
  } catch (error) {
    console.error('Get notifications failed:', error);
    res.status(500).json({ error: 'Unable to load notifications.' });
  }
});

notificationsRouter.patch('/:id/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, id), eq(notifications.recipientUserId, req.auth!.userId)));
    res.json({ ok: true });
  } catch (error) {
    console.error('Mark notification read failed:', error);
    res.status(500).json({ error: 'Could not update notification.' });
  }
});

notificationsRouter.post('/read-all', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.recipientUserId, req.auth!.userId));
    res.json({ ok: true });
  } catch (error) {
    console.error('Read all notifications failed:', error);
    res.status(500).json({ error: 'Could not mark notifications read.' });
  }
});

// --- LEAVE REQUESTS ---
academicsRouter.get('/leaves', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = req.auth!.schoolId;
    const [rows, allStudents, allFaculty, allUsers, allEnrollments] = await Promise.all([
      db.select().from(leaveRequests).where(eq(leaveRequests.schoolId, schoolId)).orderBy(desc(leaveRequests.createdAt)),
      db.select().from(students).where(eq(students.schoolId, schoolId)),
      db.select().from(facultyProfiles).where(eq(facultyProfiles.schoolId, schoolId)),
      db.select({ id: users.id, fullName: users.fullName }).from(users).where(eq(users.schoolId, schoolId)),
      db.select().from(studentEnrollments).where(eq(studentEnrollments.schoolId, schoolId)),
    ]);

    const stMap = new Map(allStudents.map((s) => [s.id, s]));
    const userMap = new Map(allUsers.map((u) => [u.id, u.fullName]));
    const facMap = new Map(allFaculty.map((f) => [f.id, userMap.get(f.userId) ?? f.facultyCode]));
    const enrollMap = new Map(allEnrollments.map((e) => [e.studentId, e.sectionId]));

    const visible = rows.filter((lr) => {
      if (req.auth!.role === 'admin') return true;
      if (req.auth!.role === 'parent') {
        return Boolean(lr.studentId && req.auth!.linkedStudentIds.includes(lr.studentId));
      }
      if (req.auth!.role === 'faculty') {
        if (lr.requesterUserId === req.auth!.userId) return true;
        if (lr.studentId) {
          const secId = enrollMap.get(lr.studentId);
          return Boolean(secId && req.auth!.assignedSectionIds.includes(secId));
        }
        return false;
      }
      return false;
    });

    res.json({
      leaves: visible.map((lr) => ({
        ...lr,
        requesterName: userMap.get(lr.requesterUserId) ?? 'User',
        subjectName: lr.studentId
          ? stMap.get(lr.studentId)?.fullName ?? 'Student'
          : lr.facultyId
            ? facMap.get(lr.facultyId) ?? 'Faculty'
            : 'Staff',
      })),
    });
  } catch (error) {
    console.error('Get leaves failed:', error);
    res.status(500).json({ error: 'Unable to load leave requests.' });
  }
});

academicsRouter.post('/leaves', requireAuth, requireRole('parent', 'faculty'), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        studentId: z.number().int().positive().nullable().optional(),
        startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        reason: z.string().trim().min(4).max(300),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'Provide start date, end date, and reason for leave.' });
      return;
    }

    if (req.auth!.role === 'parent') {
      if (
        !parsed.data.studentId ||
        !canParentAccessStudent('parent', req.auth!.linkedStudentIds, parsed.data.studentId)
      ) {
        res.status(403).json({ error: 'Forbidden: Select one of your linked children.' });
        return;
      }
    }

    const [created] = await db
      .insert(leaveRequests)
      .values({
        schoolId: req.auth!.schoolId,
        requesterUserId: req.auth!.userId,
        requesterRole: req.auth!.role,
        studentId: req.auth!.role === 'parent' ? parsed.data.studentId! : null,
        facultyId: req.auth!.role === 'faculty' ? req.auth!.facultyProfileId : null,
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate,
        reason: parsed.data.reason,
        status: 'pending',
      })
      .returning();

    await logAudit(req, 'LEAVE_REQUESTED', 'leave_request', String(created.id), `${req.auth!.fullName} submitted leave request (${created.startDate} to ${created.endDate}).`);
    res.status(201).json({ leave: created });
  } catch (error) {
    console.error('Create leave failed:', error);
    res.status(500).json({ error: 'Could not submit leave request.' });
  }
});

academicsRouter.patch('/leaves/:id', requireAuth, requireRole('admin', 'faculty'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const parsed = z.object({ status: z.enum(['approved', 'rejected']) }).safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid leave decision.' });
      return;
    }

    const [existing] = await db.select().from(leaveRequests).where(eq(leaveRequests.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Leave request not found.' });
      return;
    }

    // Faculty can only approve student leaves in their assigned sections
    if (req.auth!.role === 'faculty') {
      if (!existing.studentId) {
        res.status(403).json({ error: 'Only Admin can review faculty leave requests.' });
        return;
      }
      const [enroll] = await db
        .select()
        .from(studentEnrollments)
        .where(eq(studentEnrollments.studentId, existing.studentId))
        .limit(1);
      if (!enroll || !canFacultyAccessSection('faculty', req.auth!.assignedSectionIds, enroll.sectionId)) {
        res.status(403).json({ error: 'Forbidden: Student is not in your assigned section.' });
        return;
      }
    }

    const [updated] = await db
      .update(leaveRequests)
      .set({
        status: parsed.data.status,
        reviewedByUserId: req.auth!.userId,
        reviewedAt: new Date(),
      })
      .where(eq(leaveRequests.id, id))
      .returning();

    await db.insert(notifications).values({
      schoolId: req.auth!.schoolId,
      recipientUserId: updated.requesterUserId,
      studentId: updated.studentId,
      type: 'leave_update',
      title: `Leave Request ${parsed.data.status.toUpperCase()}`,
      body: `Your leave request for ${updated.startDate} to ${updated.endDate} has been ${parsed.data.status} by ${req.auth!.fullName}.`,
    });

    await logAudit(req, 'LEAVE_REVIEWED', 'leave_request', String(id), `${req.auth!.fullName} ${parsed.data.status} leave request #${id}.`);
    res.json({ leave: updated });
  } catch (error) {
    console.error('Review leave failed:', error);
    res.status(500).json({ error: 'Unable to update leave status.' });
  }
});

// --- PARENT MULTI-CHILD DASHBOARD & PREFERENCES ---
parentsRouter.get('/children', requireAuth, requireRole('parent'), async (req: AuthRequest, res) => {
  try {
    const linkedIds = req.auth!.linkedStudentIds;
    if (linkedIds.length === 0) {
      res.json({ children: [] });
      return;
    }

    const today = getTodayIsoDate();
    const [stRows, enrollRows, allClasses, allSections, allAtt, allInvoices, allReports, allExams] =
      await Promise.all([
        db.select().from(students).where(inArray(students.id, linkedIds)),
        db.select().from(studentEnrollments).where(inArray(studentEnrollments.studentId, linkedIds)),
        db.select().from(classes).where(eq(classes.schoolId, req.auth!.schoolId)),
        db.select().from(sections).where(eq(sections.schoolId, req.auth!.schoolId)),
        db
          .select()
          .from(studentAttendance)
          .where(inArray(studentAttendance.studentId, linkedIds))
          .orderBy(desc(studentAttendance.attendanceDate)),
        db.select().from(studentFeeInvoices).where(inArray(studentFeeInvoices.studentId, linkedIds)),
        db.select().from(reportCards).where(inArray(reportCards.studentId, linkedIds)),
        db.select().from(examinations).where(eq(examinations.schoolId, req.auth!.schoolId)),
      ]);

    const clsMap = new Map(allClasses.map((c) => [c.id, c.name]));
    const secMap = new Map(allSections.map((s) => [s.id, s.name]));
    const examMap = new Map(allExams.map((e) => [e.id, e]));

    const children = stRows.map((st) => {
      const enroll = enrollRows.find((e) => e.studentId === st.id);
      const myAtt = allAtt.filter((a) => a.studentId === st.id);
      const todayRec = myAtt.find((a) => a.attendanceDate === today);
      const attSummary = computeAttendanceSummary(myAtt.map((a) => a.status as AttendanceStatus));

      const myInvoices = allInvoices.filter((inv) => inv.studentId === st.id);
      const pendingFees = myInvoices.reduce((s, i) => s + Number(i.pendingAmount), 0);
      const unpaidSorted = myInvoices
        .filter((i) => Number(i.pendingAmount) > 0)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

      const publishedReports = allReports
        .filter((r) => r.studentId === st.id && examMap.get(r.examinationId)?.isPublished)
        .map((r) => ({
          ...r,
          examinationName: examMap.get(r.examinationId)?.name ?? 'Exam',
        }));

      return {
        ...st,
        classId: enroll?.classId ?? null,
        className: enroll ? clsMap.get(enroll.classId) ?? '' : '',
        sectionId: enroll?.sectionId ?? null,
        sectionName: enroll ? secMap.get(enroll.sectionId) ?? '' : '',
        rollNumber: enroll?.rollNumber ?? 0,
        todayAttendance: todayRec?.status ?? 'not_marked',
        attendanceSummary: attSummary,
        pendingFees: Math.round(pendingFees * 100) / 100,
        nextDueDate: unpaidSorted[0]?.dueDate ?? null,
        latestReport: publishedReports[0] ?? null,
      };
    });

    res.json({ children });
  } catch (error) {
    console.error('Get parent children failed:', error);
    res.status(500).json({ error: 'Unable to load linked children.' });
  }
});

parentsRouter.put('/preferences', requireAuth, requireRole('parent'), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        attendance: z.boolean(),
        fees: z.boolean(),
        exams: z.boolean(),
        announcements: z.boolean(),
      })
      .safeParse(req.body);
    if (!parsed.success || !req.auth!.parentProfileId) {
      res.status(400).json({ error: 'Invalid notification preferences.' });
      return;
    }

    const [updated] = await db
      .update(parentProfiles)
      .set({ notificationPrefs: parsed.data, updatedAt: new Date() })
      .where(eq(parentProfiles.id, req.auth!.parentProfileId))
      .returning();

    res.json({ preferences: updated.notificationPrefs });
  } catch (error) {
    console.error('Update parent prefs failed:', error);
    res.status(500).json({ error: 'Unable to save preferences.' });
  }
});

// --- REPORTS & CSV EXPORTS ---
reportsRouter.get('/:type', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const schoolId = req.auth!.schoolId;
    const type = String(req.params.type);
    const asCsv = req.query.format === 'csv';

    let title = 'School Report';
    let headers: string[] = [];
    let rows: Array<Array<unknown>> = [];

    if (type === 'student-attendance') {
      title = 'Student Attendance Report';
      headers = ['Student ID', 'Student Name', 'Class', 'Section', 'Total Days', 'Present', 'Absent', 'Leave', 'Attendance %'];
      const [stRows, enrolls, clsRows, secRows, attRows] = await Promise.all([
        db.select().from(students).where(eq(students.schoolId, schoolId)),
        db.select().from(studentEnrollments).where(eq(studentEnrollments.schoolId, schoolId)),
        db.select().from(classes).where(eq(classes.schoolId, schoolId)),
        db.select().from(sections).where(eq(sections.schoolId, schoolId)),
        db.select().from(studentAttendance).where(eq(studentAttendance.schoolId, schoolId)),
      ]);
      const clsMap = new Map(clsRows.map((c) => [c.id, c.name]));
      const secMap = new Map(secRows.map((s) => [s.id, s.name]));
      rows = stRows.map((st) => {
        const en = enrolls.find((e) => e.studentId === st.id);
        const sum = computeAttendanceSummary(
          attRows.filter((a) => a.studentId === st.id).map((a) => a.status as AttendanceStatus),
        );
        return [
          st.studentCode,
          st.fullName,
          en ? clsMap.get(en.classId) ?? '' : '',
          en ? secMap.get(en.sectionId) ?? '' : '',
          sum.total,
          sum.present,
          sum.absent,
          sum.leave,
          `${sum.percentage}%`,
        ];
      });
    } else if (type === 'faculty-attendance') {
      title = 'Faculty Attendance Report';
      headers = ['Faculty ID', 'Name', 'Department', 'Date', 'Check-In', 'Check-Out', 'Status'];
      const [facRows, userRows, attRows] = await Promise.all([
        db.select().from(facultyProfiles).where(eq(facultyProfiles.schoolId, schoolId)),
        db.select().from(users).where(eq(users.schoolId, schoolId)),
        db
          .select()
          .from(facultyAttendance)
          .where(eq(facultyAttendance.schoolId, schoolId))
          .orderBy(desc(facultyAttendance.attendanceDate)),
      ]);
      const uMap = new Map(userRows.map((u) => [u.id, u.fullName]));
      const fMap = new Map(facRows.map((f) => [f.id, f]));
      rows = attRows.map((a) => {
        const f = fMap.get(a.facultyId);
        return [
          f?.facultyCode ?? '',
          f ? uMap.get(f.userId) ?? '' : '',
          f?.department ?? '',
          a.attendanceDate,
          a.checkInTime ?? '-',
          a.checkOutTime ?? '-',
          a.status,
        ];
      });
    } else if (type === 'fee-collection' || type === 'pending-fees') {
      const onlyPending = type === 'pending-fees';
      title = onlyPending ? 'Pending Fee Report' : 'Fee Collection Report';
      headers = ['Invoice #', 'Student ID', 'Student Name', 'Category', 'Total (₹)', 'Paid (₹)', 'Pending (₹)', 'Due Date', 'Status'];
      const [invRows, stRows] = await Promise.all([
        db.select().from(studentFeeInvoices).where(eq(studentFeeInvoices.schoolId, schoolId)),
        db.select().from(students).where(eq(students.schoolId, schoolId)),
      ]);
      const stMap = new Map(stRows.map((s) => [s.id, s]));
      rows = invRows
        .filter((inv) => (!onlyPending ? true : Number(inv.pendingAmount) > 0))
        .map((inv) => [
          inv.invoiceNumber,
          stMap.get(inv.studentId)?.studentCode ?? '',
          stMap.get(inv.studentId)?.fullName ?? '',
          inv.category,
          inv.totalAmount,
          inv.paidAmount,
          inv.pendingAmount,
          inv.dueDate,
          inv.status,
        ]);
    } else if (type === 'exam-performance') {
      title = 'Examination Performance Report';
      headers = ['Examination', 'Student ID', 'Student Name', 'Obtained', 'Max', 'Percentage', 'Grade', 'GPA', 'Rank'];
      const [rcRows, examRows, stRows] = await Promise.all([
        db.select().from(reportCards),
        db.select().from(examinations).where(eq(examinations.schoolId, schoolId)),
        db.select().from(students).where(eq(students.schoolId, schoolId)),
      ]);
      const eMap = new Map(examRows.map((e) => [e.id, e.name]));
      const stMap = new Map(stRows.map((s) => [s.id, s]));
      rows = rcRows.map((rc) => [
        eMap.get(rc.examinationId) ?? 'Exam',
        stMap.get(rc.studentId)?.studentCode ?? '',
        stMap.get(rc.studentId)?.fullName ?? '',
        rc.totalObtained,
        rc.totalMax,
        `${rc.percentage}%`,
        rc.overallGrade,
        rc.gpa,
        rc.rankInSection ?? '-',
      ]);
    } else {
      title = 'Class & Section Summary Report';
      headers = ['Class', 'Section', 'Room', 'Capacity', 'Enrolled Students'];
      const [clsRows, secRows, enrolls] = await Promise.all([
        db.select().from(classes).where(eq(classes.schoolId, schoolId)),
        db.select().from(sections).where(eq(sections.schoolId, schoolId)),
        db.select().from(studentEnrollments).where(eq(studentEnrollments.schoolId, schoolId)),
      ]);
      const clsMap = new Map(clsRows.map((c) => [c.id, c]));
      rows = secRows.map((s) => [
        clsMap.get(s.classId)?.name ?? '',
        `Section ${s.name}`,
        s.roomNumber ?? '-',
        s.capacity,
        enrolls.filter((e) => e.sectionId === s.id).length,
      ]);
    }

    if (asCsv) {
      const csv = formatCsvReport(headers, rows);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${type}-${getTodayIsoDate()}.csv"`);
      res.send(csv);
      return;
    }

    res.json({ title, generatedAt: new Date().toISOString(), headers, rows });
  } catch (error) {
    console.error('Generate report failed:', error);
    res.status(500).json({ error: 'Unable to generate report.' });
  }
});
