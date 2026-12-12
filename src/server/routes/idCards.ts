import { Router } from 'express';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  academicSessions,
  classes,
  facultyAssignments,
  facultyProfiles,
  idCardTemplates,
  parentProfiles,
  schools,
  sections,
  studentEnrollments,
  studentParentLinks,
  students,
  users,
} from '../../db/schema.ts';
import { logAudit, requireAuth, requireRole, type AuthRequest } from '../../middleware/auth.ts';
import {
  buildDemoIdCardTemplate,
  isValidHexColor,
  isValidStudentPhotoUrl,
  isValidTemplateAssetUrl,
  type IdCardTemplate,
  type IdCardType,
} from '../../lib/idCardLogic.js';

export const idCardsRouter = Router();

idCardsRouter.get('/:kind/:idCode', (req, res) => {
  const kind = req.params.kind;
  const idCode = decodeURIComponent(String(req.params.idCode || '')).trim();
  if ((kind !== 's' && kind !== 'f') || !idCode) {
    res.status(400).send('Invalid digital ID verification link.');
    return;
  }
  res.redirect(302, `/api/id-cards/verify/${kind === 'f' ? 'faculty' : 'student'}/${encodeURIComponent(idCode)}`);
});

const templateUpdateSchema = z.object({
  templateName: z.string().trim().min(1).max(100),
  orientation: z.enum(['portrait', 'landscape']),
  layoutStyle: z.enum(['demo_crest', 'royal_stripe', 'modern_glass', 'custom_image']),
  primaryColor: z.string(),
  secondaryColor: z.string(),
  accentColor: z.string(),
  schoolTitle: z.string().trim().min(1).max(150),
  schoolSubtitle: z.string().trim().max(150),
  cardTitle: z.string().trim().min(1).max(100),
  academicSession: z.string().trim().min(1).max(30),
  validUntil: z.string().trim().min(1).max(30),
  schoolAddress: z.string().trim().max(250),
  helplinePhone: z.string().trim().max(30),
  principalName: z.string().trim().min(1).max(100),
  principalTitle: z.string().trim().min(1).max(100),
  logoUrl: z.string().nullable().optional(),
  backgroundImageUrl: z.string().nullable().optional(),
  signatureImageUrl: z.string().nullable().optional(),
  backInstructions: z.array(z.string().trim().min(1).max(300)).max(6),
  fieldConfig: z.object({
    showQrCode: z.boolean(),
    showBloodGroup: z.boolean(),
    showDob: z.boolean(),
    showEmergencyContact: z.boolean(),
    showAddress: z.boolean(),
    showParentOrDepartment: z.boolean(),
    showSignature: z.boolean(),
  }),
});

async function ensureTemplate(schoolId: number, cardType: IdCardType, updatedByUserId?: number): Promise<IdCardTemplate> {
  const [existing] = await db
    .select()
    .from(idCardTemplates)
    .where(and(eq(idCardTemplates.schoolId, schoolId), eq(idCardTemplates.cardType, cardType)))
    .limit(1);
  if (existing) return existing as unknown as IdCardTemplate;

  const [school] = await db.select().from(schools).where(eq(schools.id, schoolId)).limit(1);
  const demo = buildDemoIdCardTemplate(cardType, school);
  const [currentSession] = await db
    .select({ name: academicSessions.name })
    .from(academicSessions)
    .where(and(eq(academicSessions.schoolId, schoolId), eq(academicSessions.isCurrent, true)))
    .limit(1);
  if (currentSession) demo.academicSession = currentSession.name;
  const [created] = await db
    .insert(idCardTemplates)
    .values({
      schoolId,
      cardType,
      templateName: demo.templateName,
      orientation: demo.orientation,
      layoutStyle: demo.layoutStyle,
      primaryColor: demo.primaryColor,
      secondaryColor: demo.secondaryColor,
      accentColor: demo.accentColor,
      schoolTitle: demo.schoolTitle,
      schoolSubtitle: demo.schoolSubtitle,
      cardTitle: demo.cardTitle,
      academicSession: demo.academicSession,
      validUntil: demo.validUntil,
      schoolAddress: demo.schoolAddress,
      helplinePhone: demo.helplinePhone,
      principalName: demo.principalName,
      principalTitle: demo.principalTitle,
      logoUrl: demo.logoUrl,
      backgroundImageUrl: demo.backgroundImageUrl,
      signatureImageUrl: demo.signatureImageUrl,
      backInstructions: demo.backInstructions,
      fieldConfig: demo.fieldConfig,
      updatedByUserId: updatedByUserId ?? null,
    })
    .returning();
  return created as unknown as IdCardTemplate;
}

async function studentCardRows(schoolId: number) {
  const rows = await db
    .select({
      student: students,
      enrollment: studentEnrollments,
      className: classes.name,
      sectionName: sections.name,
    })
    .from(students)
    .leftJoin(studentEnrollments, eq(studentEnrollments.studentId, students.id))
    .leftJoin(classes, eq(classes.id, studentEnrollments.classId))
    .leftJoin(sections, eq(sections.id, studentEnrollments.sectionId))
    .where(eq(students.schoolId, schoolId));

  return await Promise.all(rows.map(async ({ student, enrollment, className, sectionName }) => {
    const [link] = await db
      .select()
      .from(studentParentLinks)
      .where(eq(studentParentLinks.studentId, student.id))
      .limit(1);
    let parentName = '';
    let parentMobile = student.emergencyContact || '';
    if (link) {
      const [parent] = await db
        .select({ fullName: parentProfiles.fullName, mobile: parentProfiles.mobile })
        .from(parentProfiles)
        .where(eq(parentProfiles.id, link.parentId))
        .limit(1);
      if (parent) {
        parentName = parent.fullName;
        parentMobile = parent.mobile;
      }
    }
    return {
      id: student.id,
      idCode: student.studentCode,
      admissionNumber: student.admissionNumber,
      fullName: student.fullName,
      photoUrl: student.photoUrl,
      dateOfBirth: student.dateOfBirth,
      bloodGroup: student.bloodGroup,
      address: student.address,
      emergencyContact: student.emergencyContact,
      parentName,
      parentMobile,
      className: className || '',
      sectionName: sectionName || '',
      rollNumber: enrollment?.rollNumber,
    };
  }));
}

async function facultyCardRows(schoolId: number) {
  const rows = await db
    .select({ faculty: facultyProfiles, user: users })
    .from(facultyProfiles)
    .innerJoin(users, eq(users.id, facultyProfiles.userId))
    .where(eq(facultyProfiles.schoolId, schoolId));
  return await Promise.all(rows.map(async ({ faculty, user }) => {
    const assignments = await db
      .select({ className: classes.name, sectionName: sections.name })
      .from(facultyAssignments)
      .leftJoin(classes, eq(classes.id, facultyAssignments.classId))
      .leftJoin(sections, eq(sections.id, facultyAssignments.sectionId))
      .where(eq(facultyAssignments.facultyId, faculty.id));
    const assignedSections = Array.from(new Set(assignments.map((item) => `${item.className || ''}-${item.sectionName || ''}`.replace(/^-|-$/g, '')).filter(Boolean))).join(', ');
    return {
      id: faculty.id,
      idCode: faculty.facultyCode,
      fullName: user.fullName,
      photoUrl: faculty.photoUrl,
      joiningDate: faculty.joiningDate,
      bloodGroup: null,
      address: faculty.address,
      emergencyContact: faculty.phone,
      department: faculty.department,
      designation: faculty.designation,
      qualification: faculty.qualification,
      assignedSections,
    };
  }));
}

idCardsRouter.get('/templates', requireAuth, async (req: AuthRequest, res) => {
  try {
    const student = await ensureTemplate(req.auth!.schoolId, 'student', req.auth!.userId);
    const faculty = await ensureTemplate(req.auth!.schoolId, 'faculty', req.auth!.userId);
    res.json({ templates: { student, faculty } });
  } catch (error) {
    console.error('Fetch ID templates failed:', error);
    res.status(500).json({ error: 'Could not load ID card templates.' });
  }
});

idCardsRouter.put('/templates/:cardType', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  const cardType = req.params.cardType as IdCardType;
  if (cardType !== 'student' && cardType !== 'faculty') {
    res.status(400).json({ error: 'Invalid card type.' });
    return;
  }
  const parsed = templateUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid template details.', issues: parsed.error.issues });
    return;
  }
  for (const color of [parsed.data.primaryColor, parsed.data.secondaryColor, parsed.data.accentColor]) {
    if (!isValidHexColor(color)) {
      res.status(400).json({ error: 'Template colors must use strict #RRGGBB format.' });
      return;
    }
  }
  for (const asset of [parsed.data.logoUrl, parsed.data.backgroundImageUrl, parsed.data.signatureImageUrl]) {
    if (!isValidTemplateAssetUrl(asset ?? null)) {
      res.status(400).json({ error: 'Template assets must be local raster paths or safe PNG/JPEG/WebP data URLs.' });
      return;
    }
  }
  try {
    await ensureTemplate(req.auth!.schoolId, cardType, req.auth!.userId);
    const [saved] = await db
      .update(idCardTemplates)
      .set({
        ...parsed.data,
        updatedByUserId: req.auth!.userId,
        updatedAt: new Date(),
      })
      .where(and(eq(idCardTemplates.schoolId, req.auth!.schoolId), eq(idCardTemplates.cardType, cardType)))
      .returning();
    await logAudit(req, 'ID_CARD_TEMPLATE_UPDATED', 'id_card_template', String(saved.id), `Published ${cardType} ID card template.`);
    res.json({ template: saved });
  } catch (error) {
    console.error('Update ID template failed:', error);
    res.status(500).json({ error: 'Could not save and publish the ID card template.' });
  }
});

idCardsRouter.post('/templates/:cardType/reset-demo', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  const cardType = req.params.cardType as IdCardType;
  if (cardType !== 'student' && cardType !== 'faculty') {
    res.status(400).json({ error: 'Invalid card type.' });
    return;
  }
  try {
    const [school] = await db.select().from(schools).where(eq(schools.id, req.auth!.schoolId)).limit(1);
    const demo = buildDemoIdCardTemplate(cardType, school);
    const [saved] = await db
      .insert(idCardTemplates)
      .values({
        schoolId: req.auth!.schoolId,
        cardType,
        templateName: demo.templateName,
        orientation: demo.orientation,
        layoutStyle: demo.layoutStyle,
        primaryColor: demo.primaryColor,
        secondaryColor: demo.secondaryColor,
        accentColor: demo.accentColor,
        schoolTitle: demo.schoolTitle,
        schoolSubtitle: demo.schoolSubtitle,
        cardTitle: demo.cardTitle,
        academicSession: demo.academicSession,
        validUntil: demo.validUntil,
        schoolAddress: demo.schoolAddress,
        helplinePhone: demo.helplinePhone,
        principalName: demo.principalName,
        principalTitle: demo.principalTitle,
        logoUrl: demo.logoUrl,
        backgroundImageUrl: demo.backgroundImageUrl,
        signatureImageUrl: demo.signatureImageUrl,
        backInstructions: demo.backInstructions,
        fieldConfig: demo.fieldConfig,
        updatedByUserId: req.auth!.userId,
      })
      .onConflictDoUpdate({
        target: [idCardTemplates.schoolId, idCardTemplates.cardType],
        set: {
          templateName: demo.templateName,
          orientation: demo.orientation,
          layoutStyle: demo.layoutStyle,
          primaryColor: demo.primaryColor,
          secondaryColor: demo.secondaryColor,
          accentColor: demo.accentColor,
          schoolTitle: demo.schoolTitle,
          schoolSubtitle: demo.schoolSubtitle,
          cardTitle: demo.cardTitle,
          academicSession: demo.academicSession,
          validUntil: demo.validUntil,
          schoolAddress: demo.schoolAddress,
          helplinePhone: demo.helplinePhone,
          principalName: demo.principalName,
          principalTitle: demo.principalTitle,
          logoUrl: demo.logoUrl,
          backgroundImageUrl: demo.backgroundImageUrl,
          signatureImageUrl: demo.signatureImageUrl,
          backInstructions: demo.backInstructions,
          fieldConfig: demo.fieldConfig,
          updatedByUserId: req.auth!.userId,
          updatedAt: new Date(),
        },
      })
      .returning();
    await logAudit(req, 'ID_CARD_TEMPLATE_RESET', 'id_card_template', String(saved.id), `Reset ${cardType} card to official demo.`);
    res.json({ template: saved });
  } catch (error) {
    console.error('Reset ID template failed:', error);
    res.status(500).json({ error: 'Could not reset the demo template.' });
  }
});

idCardsRouter.get('/verify/:cardType/:idCode', async (req, res) => {
  const cardType = req.params.cardType;
  const idCode = decodeURIComponent(String(req.params.idCode || '')).trim();
  if ((cardType !== 'student' && cardType !== 'faculty') || !idCode) {
    res.status(400).send('Invalid digital ID verification link.');
    return;
  }
  try {
    let publicCard: {
      name: string;
      code: string;
      type: string;
      classOrDepartment: string;
      session: string;
      validUntil: string;
      schoolName: string;
      schoolSubtitle: string;
      cardTitle: string;
      primaryColor: string;
      accentColor: string;
      photoUrl: string | null;
    } | null = null;

    if (cardType === 'student') {
      const matches = await db.select().from(students).where(eq(students.studentCode, idCode)).limit(2);
      const student = matches.length === 1 ? matches[0] : null;
      if (student) {
        const [enrollment] = await db.select({ className: classes.name, sectionName: sections.name }).from(studentEnrollments).leftJoin(classes, eq(classes.id, studentEnrollments.classId)).leftJoin(sections, eq(sections.id, studentEnrollments.sectionId)).where(eq(studentEnrollments.studentId, student.id)).limit(1);
        const template = await ensureTemplate(student.schoolId, 'student');
        publicCard = {
          name: student.fullName,
          code: student.studentCode,
          type: 'Student',
          classOrDepartment: `${enrollment?.className || ''}${enrollment?.sectionName ? ` · Section ${enrollment.sectionName}` : ''}`.trim(),
          session: template.academicSession,
          validUntil: template.validUntil,
          schoolName: template.schoolTitle,
          schoolSubtitle: template.schoolSubtitle,
          cardTitle: template.cardTitle,
          primaryColor: isValidHexColor(template.primaryColor) ? template.primaryColor : '#312e81',
          accentColor: isValidHexColor(template.accentColor) ? template.accentColor : '#f59e0b',
          photoUrl: student.photoUrl,
        };
      }
    } else {
      const matches = await db.select({ profile: facultyProfiles, user: users }).from(facultyProfiles).innerJoin(users, eq(users.id, facultyProfiles.userId)).where(eq(facultyProfiles.facultyCode, idCode)).limit(2);
      const faculty = matches.length === 1 ? matches[0] : null;
      if (faculty) {
        const template = await ensureTemplate(faculty.profile.schoolId, 'faculty');
        publicCard = {
          name: faculty.user.fullName,
          code: faculty.profile.facultyCode,
          type: 'Faculty',
          classOrDepartment: `${faculty.profile.designation} · ${faculty.profile.department}`,
          session: template.academicSession,
          validUntil: template.validUntil,
          schoolName: template.schoolTitle,
          schoolSubtitle: template.schoolSubtitle,
          cardTitle: template.cardTitle,
          primaryColor: isValidHexColor(template.primaryColor) ? template.primaryColor : '#115e59',
          accentColor: isValidHexColor(template.accentColor) ? template.accentColor : '#f59e0b',
          photoUrl: faculty.profile.photoUrl,
        };
      }
    }

    if (!publicCard) {
      res.status(404).send('Digital ID cardholder was not found.');
      return;
    }
    const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' })[char] || char);
    const photo = publicCard.photoUrl ? `<img class="photo" src="${escapeHtml(publicCard.photoUrl)}" alt="${escapeHtml(publicCard.name)}"/>` : '';
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"/><meta name="theme-color" content="${escapeHtml(publicCard.primaryColor)}"/><title>${escapeHtml(publicCard.schoolName)} - Verified ID</title><style>*{box-sizing:border-box}body{margin:0;padding:24px 14px;font-family:system-ui,-apple-system,sans-serif;background:#eef2ff;color:#0f172a}.wrap{max-width:430px;margin:20px auto}.badge{display:inline-flex;align-items:center;gap:7px;padding:7px 12px;border-radius:999px;background:#ecfdf5;color:#047857;font-weight:800;font-size:12px}.card{margin-top:16px;overflow:hidden;background:#fff;border:1.5px solid #e2e8f0;border-radius:24px;box-shadow:0 20px 50px rgba(79,70,229,.14)}.head{padding:22px 18px 18px;color:white;background:${escapeHtml(publicCard.primaryColor)}}.school{font-weight:900;font-size:19px;line-height:1.2}.subtitle{margin-top:5px;font-size:10px;font-weight:700;letter-spacing:.08em;opacity:.9}.title{display:inline-block;margin-top:14px;padding:7px 12px;border-radius:99px;background:${escapeHtml(publicCard.accentColor)};color:#0f172a;font-size:10px;font-weight:900}.identity{display:flex;align-items:center;gap:16px;padding:20px}.photo{width:88px;height:88px;flex:none;border:3px solid ${escapeHtml(publicCard.accentColor)};border-radius:50%;object-fit:contain;background:#f1f5f9}.name{font-size:21px;font-weight:900;line-height:1.15}.code{margin-top:7px;color:${escapeHtml(publicCard.primaryColor)};font-family:ui-monospace,monospace;font-size:13px;font-weight:900}.row{display:flex;justify-content:space-between;gap:12px;border-top:1px solid #e2e8f0;padding:12px 18px;font-size:13px}.label{color:#64748b}.value{font-weight:800;text-align:right}.valid{padding:12px 18px;color:#fff;background:${escapeHtml(publicCard.primaryColor)};font-size:11px;font-weight:800;text-align:center}.privacy{margin:14px 4px;color:#64748b;font-size:11px;line-height:1.5;text-align:center}</style></head><body><main class="wrap"><span class="badge">✓ VERIFIED DIGITAL ID</span><section class="card" aria-label="Verified digital identity card"><header class="head"><div class="school">${escapeHtml(publicCard.schoolName)}</div><div class="subtitle">${escapeHtml(publicCard.schoolSubtitle)}</div><div class="title">${escapeHtml(publicCard.cardTitle)}</div></header><div class="identity">${photo}<div><div class="name">${escapeHtml(publicCard.name)}</div><div class="code">${escapeHtml(publicCard.code)}</div></div></div><div class="row"><span class="label">Identity Type</span><span class="value">${escapeHtml(publicCard.type)}</span></div><div class="row"><span class="label">${cardType === 'student' ? 'Class / Section' : 'Role / Department'}</span><span class="value">${escapeHtml(publicCard.classOrDepartment || '—')}</span></div><div class="row"><span class="label">Academic Session</span><span class="value">${escapeHtml(publicCard.session)}</span></div><div class="valid">VALID UNTIL: ${escapeHtml(publicCard.validUntil)}</div></section><p class="privacy">Only identity and school information is shown. Private contact, address, date-of-birth and guardian details are not displayed.</p></main></body></html>`);
  } catch (error) {
    console.error('Public ID verification failed:', error);
    res.status(500).send('Unable to verify this digital ID.');
  }
});

idCardsRouter.get('/directory', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const studentTemplate = await ensureTemplate(req.auth!.schoolId, 'student');
    const facultyTemplate = await ensureTemplate(req.auth!.schoolId, 'faculty');
    const [studentCards, facultyCards] = await Promise.all([
      studentCardRows(req.auth!.schoolId),
      facultyCardRows(req.auth!.schoolId),
    ]);
    res.json({
      templates: { student: studentTemplate, faculty: facultyTemplate },
      studentCards,
      facultyCards,
    });
  } catch (error) {
    console.error('Fetch ID directory failed:', error);
    res.status(500).json({ error: 'Could not load the issued ID directory.' });
  }
});

idCardsRouter.get('/my-card', requireAuth, requireRole('parent', 'faculty'), async (req: AuthRequest, res) => {
  try {
    if (req.auth!.role === 'faculty') {
      if (!req.auth!.facultyProfileId) {
        res.status(404).json({ error: 'Faculty profile not found.' });
        return;
      }
      const [faculty] = await db
        .select({ faculty: facultyProfiles, user: users })
        .from(facultyProfiles)
        .innerJoin(users, eq(users.id, facultyProfiles.userId))
        .where(and(eq(facultyProfiles.id, req.auth!.facultyProfileId), eq(facultyProfiles.schoolId, req.auth!.schoolId)))
        .limit(1);
      if (!faculty) {
        res.status(404).json({ error: 'Faculty cardholder not found.' });
        return;
      }
      const card = (await facultyCardRows(req.auth!.schoolId)).find((row) => row.id === faculty.faculty.id);
      const template = await ensureTemplate(req.auth!.schoolId, 'faculty');
      res.json({ cardData: card, template });
      return;
    }

    const studentId = req.auth!.scopedStudentId;
    if (!studentId) {
      res.status(404).json({ error: 'No linked student is available for this account.' });
      return;
    }
    const card = (await studentCardRows(req.auth!.schoolId)).find((row) => row.id === studentId);
    if (!card) {
      res.status(404).json({ error: 'Linked student cardholder not found.' });
      return;
    }
    const template = await ensureTemplate(req.auth!.schoolId, 'student');
    res.json({ cardData: card, template });
  } catch (error) {
    console.error('Fetch personal ID card failed:', error);
    res.status(500).json({ error: 'Could not load your digital ID card.' });
  }
});
