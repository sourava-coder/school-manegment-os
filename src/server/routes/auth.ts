import crypto from 'node:crypto';
import { Router } from 'express';
import { and, eq, or } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  academicSessions,
  facultyProfiles,
  parentProfiles,
  refreshTokens,
  roles,
  schools,
  studentParentLinks,
  students,
  users,
} from '../../db/schema.ts';
import {
  buildAuthContextForUser,
  logAudit,
  rateLimit,
  requireAuth,
  type AuthRequest,
} from '../../middleware/auth.ts';
import {
  constantTimeStringEqual,
  hashPassword,
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyPassword,
  verifyRefreshToken,
} from '../../lib/security.ts';
import {
  resolveEnvAdminCredentials,
  shouldRequireAdminSetup,
} from '../../lib/schoolLogic.ts';

export const authRouter = Router();

authRouter.use(rateLimit(60_000, 60));

const loginSchema = z.object({
  portal: z.enum(['admin', 'faculty', 'parent']),
  identifier: z.string().trim().min(2).max(120),
  password: z.string().min(4).max(128),
});

const adminSetupSchema = z.object({
  identifier: z.string().trim().min(3).max(120),
  fullName: z.string().trim().min(2).max(100),
  password: z.string().min(6).max(128),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(10),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(4).max(128),
  newPassword: z.string().min(6).max(128),
});

async function issueSessionTokens(
  userId: number,
  existingFamilyId?: string,
  requestedScopedStudentId?: number | null,
) {
  const ctx = await buildAuthContextForUser(userId, requestedScopedStudentId);
  if (!ctx) throw new Error('Account unavailable.');

  const familyId = existingFamilyId || crypto.randomUUID();
  const accessToken = signAccessToken({
    sub: ctx.userId,
    role: ctx.role,
    schoolId: ctx.schoolId,
    email: ctx.email,
    fullName: ctx.fullName,
    scopedStudentId: ctx.scopedStudentId,
  });
  const refreshToken = signRefreshToken(ctx.userId, familyId, ctx.scopedStudentId);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  await db.insert(refreshTokens).values({
    userId: ctx.userId,
    tokenHash: hashToken(refreshToken),
    familyId,
    isRevoked: false,
    expiresAt,
  });

  await db
    .update(users)
    .set({ lastLoginAt: new Date(), updatedAt: new Date() })
    .where(eq(users.id, ctx.userId));

  return { accessToken, refreshToken, context: ctx };
}

function formatUserResponse(
  user: typeof users.$inferSelect,
  context: Awaited<ReturnType<typeof buildAuthContextForUser>>,
) {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    mobile: user.mobile,
    loginCode: user.loginCode,
    avatarUrl: user.avatarUrl,
    role: context!.role,
    facultyProfileId: context!.facultyProfileId,
    assignedSectionIds: context!.assignedSectionIds,
    parentProfileId: context!.parentProfileId,
    linkedStudentIds: context!.linkedStudentIds,
    scopedStudentId: context!.scopedStudentId,
  };
}

// Check whether .env admin credentials are configured or one-time first-run setup is needed
authRouter.get('/admin-status', async (_req, res) => {
  try {
    const envAdmin = resolveEnvAdminCredentials(process.env);
    const [adminRole] = await db.select().from(roles).where(eq(roles.name, 'admin')).limit(1);
    const [adminUser] = adminRole
      ? await db.select().from(users).where(eq(users.roleId, adminRole.id)).limit(1)
      : [];

    res.json({
      envConfigured: envAdmin.configured,
      setupRequired: shouldRequireAdminSetup(envAdmin.configured, Boolean(adminUser?.passwordHash)),
    });
  } catch (error) {
    console.error('Admin status error:', error);
    res.status(500).json({ error: 'Unable to check admin status.' });
  }
});

// One-time First-Run Admin Setup (ONLY available when .env ADMIN_EMAIL/ADMIN_PASSWORD are unset and no admin password is claimed yet)
authRouter.post('/admin-setup', async (req, res) => {
  try {
    const envAdmin = resolveEnvAdminCredentials(process.env);
    if (envAdmin.configured) {
      res.status(403).json({
        error: 'Admin login is configured via the .env file. Please sign in with your .env Admin credentials.',
      });
      return;
    }

    const parsed = adminSetupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid Admin ID/email, name, and password (min 6 characters).' });
      return;
    }

    const [adminRole] = await db.select().from(roles).where(eq(roles.name, 'admin')).limit(1);
    if (!adminRole) {
      res.status(500).json({ error: 'Admin role not initialized.' });
      return;
    }

    const [adminUser] = await db.select().from(users).where(eq(users.roleId, adminRole.id)).limit(1);
    if (!adminUser) {
      res.status(404).json({ error: 'School admin account not found.' });
      return;
    }
    if (adminUser.passwordHash) {
      res.status(403).json({ error: 'Admin credentials are already configured. Please sign in.' });
      return;
    }

    const normalizedId = parsed.data.identifier.trim();
    const isEmail = normalizedId.includes('@');
    const [updatedAdmin] = await db
      .update(users)
      .set({
        email: isEmail ? normalizedId.toLowerCase() : `${normalizedId.toLowerCase()}@admin.local`,
        loginCode: isEmail ? 'ADM-001' : normalizedId.toUpperCase(),
        fullName: parsed.data.fullName.trim(),
        passwordHash: hashPassword(parsed.data.password),
        isActive: true,
        updatedAt: new Date(),
      })
      .where(eq(users.id, adminUser.id))
      .returning();

    const session = await issueSessionTokens(updatedAdmin.id);
    const [school] = await db.select().from(schools).where(eq(schools.id, updatedAdmin.schoolId)).limit(1);

    res.status(201).json({
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      user: formatUserResponse(updatedAdmin, session.context),
      school,
    });
  } catch (error) {
    console.error('Admin setup failed:', error);
    res.status(500).json({ error: 'Could not complete initial admin setup.' });
  }
});

authRouter.post('/login', async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide valid login credentials.' });
      return;
    }

    const { portal, identifier, password } = parsed.data;
    const normalized = identifier.trim();

    const [roleRow] = await db.select().from(roles).where(eq(roles.name, portal)).limit(1);
    if (!roleRow) {
      res.status(400).json({ error: 'Unsupported portal role.' });
      return;
    }

    // ADMIN LOGIN: Strictly verify against .env ADMIN_EMAIL/ADMIN_ID & ADMIN_PASSWORD when configured
    if (portal === 'admin') {
      const envAdmin = resolveEnvAdminCredentials(process.env);
      if (envAdmin.configured && envAdmin.identifier && envAdmin.password) {
        const idMatches = normalized.toLowerCase() === envAdmin.identifier.toLowerCase();
        const pwMatches = constantTimeStringEqual(password, envAdmin.password);
        if (!idMatches || !pwMatches) {
          res.status(401).json({
            error: 'Invalid Admin ID or password. Please use the credentials configured in your .env file.',
          });
          return;
        }

        const [existingAdmin] = await db
          .select()
          .from(users)
          .where(eq(users.roleId, roleRow.id))
          .limit(1);

        if (!existingAdmin || !existingAdmin.isActive) {
          res.status(403).json({ error: 'Admin account is unavailable.' });
          return;
        }

        const targetEmail = envAdmin.identifier.includes('@')
          ? envAdmin.identifier.toLowerCase()
          : existingAdmin.email;
        const targetCode = envAdmin.identifier.includes('@')
          ? existingAdmin.loginCode
          : envAdmin.identifier.toUpperCase();
        const targetName = envAdmin.fullName || existingAdmin.fullName;

        let activeAdmin = existingAdmin;
        if (
          existingAdmin.email !== targetEmail ||
          existingAdmin.fullName !== targetName ||
          existingAdmin.loginCode !== targetCode
        ) {
          const [synced] = await db
            .update(users)
            .set({
              email: targetEmail,
              fullName: targetName,
              loginCode: targetCode,
              updatedAt: new Date(),
            })
            .where(eq(users.id, existingAdmin.id))
            .returning();
          if (synced) activeAdmin = synced;
        }

        const session = await issueSessionTokens(activeAdmin.id);
        const [school] = await db.select().from(schools).where(eq(schools.id, activeAdmin.schoolId)).limit(1);
        res.json({
          accessToken: session.accessToken,
          refreshToken: session.refreshToken,
          user: formatUserResponse(activeAdmin, session.context),
          school,
        });
        return;
      }
    }

    // PARENT / STUDENT LOGIN: Support signing in directly with a single Student ID (studentCode / admissionNumber)
    let matchedUser: typeof users.$inferSelect | undefined;
    let scopedStudentId: number | null = null;

    if (portal === 'parent') {
      const [matchedStudent] = await db
        .select()
        .from(students)
        .where(
          or(
            eq(students.studentCode, normalized.toUpperCase()),
            eq(students.admissionNumber, normalized.toUpperCase()),
          ),
        )
        .limit(1);

      if (matchedStudent) {
        const [link] = await db
          .select()
          .from(studentParentLinks)
          .where(eq(studentParentLinks.studentId, matchedStudent.id))
          .limit(1);
        if (link) {
          const [pp] = await db
            .select()
            .from(parentProfiles)
            .where(eq(parentProfiles.id, link.parentId))
            .limit(1);
          if (pp) {
            const [linkedUser] = await db
              .select()
              .from(users)
              .where(and(eq(users.id, pp.userId), eq(users.roleId, roleRow.id)))
              .limit(1);
            if (linkedUser) {
              matchedUser = linkedUser;
              scopedStudentId = matchedStudent.id;
            }
          }
        }
      }
    }

    // FACULTY, PARENT (by mobile/email/loginCode), or first-run-claimed ADMIN login
    if (!matchedUser) {
      const [userByAccount] = await db
        .select()
        .from(users)
        .where(
          and(
            eq(users.roleId, roleRow.id),
            or(
              eq(users.email, normalized.toLowerCase()),
              eq(users.loginCode, normalized.toUpperCase()),
              eq(users.mobile, normalized),
            ),
          ),
        )
        .limit(1);
      matchedUser = userByAccount;
    }

    if (
      !matchedUser ||
      !matchedUser.isActive ||
      !matchedUser.passwordHash ||
      !verifyPassword(password, matchedUser.passwordHash)
    ) {
      res.status(401).json({
        error:
          portal === 'admin'
            ? 'Invalid Admin ID or password.'
            : 'Invalid ID or password. Please use the credentials created by your School Admin.',
      });
      return;
    }

    const session = await issueSessionTokens(matchedUser.id, undefined, scopedStudentId);
    const [school] = await db.select().from(schools).where(eq(schools.id, matchedUser.schoolId)).limit(1);
    res.json({
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      user: formatUserResponse(matchedUser, session.context),
      school,
    });
  } catch (error) {
    console.error('Login failed:', error);
    res.status(500).json({ error: 'Unable to complete login. Please try again.' });
  }
});

// Permanently disable unauthenticated demo bypasses and self-registration
authRouter.post('/demo-session', (_req, res) => {
  res.status(403).json({
    error: 'Direct demo login is disabled. Sign in with your issued ID and password.',
  });
});

authRouter.post('/firebase-sync', (_req, res) => {
  res.status(403).json({
    error: 'Self-registration is disabled. Accounts can only be created by the School Admin.',
  });
});

authRouter.post('/refresh', async (req, res) => {
  try {
    const parsed = refreshSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Missing refresh token.' });
      return;
    }

    const decoded = verifyRefreshToken(parsed.data.refreshToken);
    if (!decoded) {
      res.status(401).json({ error: 'Invalid refresh token.' });
      return;
    }

    const incomingHash = hashToken(parsed.data.refreshToken);
    const [stored] = await db
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, incomingHash))
      .limit(1);

    if (!stored || stored.isRevoked || stored.expiresAt < new Date()) {
      if (stored) {
        await db
          .update(refreshTokens)
          .set({ isRevoked: true })
          .where(eq(refreshTokens.familyId, stored.familyId));
      }
      res.status(401).json({ error: 'Refresh token revoked or expired. Please sign in again.' });
      return;
    }

    await db.update(refreshTokens).set({ isRevoked: true }).where(eq(refreshTokens.id, stored.id));
    const rotated = await issueSessionTokens(decoded.sub, stored.familyId, decoded.scopedStudentId);
    res.json({
      accessToken: rotated.accessToken,
      refreshToken: rotated.refreshToken,
    });
  } catch (error) {
    console.error('Token refresh failed:', error);
    res.status(500).json({ error: 'Could not refresh session.' });
  }
});

authRouter.post('/logout', async (req, res) => {
  try {
    const token = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : null;
    if (token) {
      await db
        .update(refreshTokens)
        .set({ isRevoked: true })
        .where(eq(refreshTokens.tokenHash, hashToken(token)));
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('Logout error:', error);
    res.status(500).json({ error: 'Logout failed.' });
  }
});

// Password recovery is managed exclusively by Admin (or .env for Admin) — never leaks reset codes
authRouter.post('/forgot-password', (_req, res) => {
  res.status(403).json({
    error: 'Self-service password reset is disabled. Contact your School Admin to update your password.',
  });
});

authRouter.post('/reset-password', (_req, res) => {
  res.status(403).json({
    error: 'Self-service password reset is disabled. Contact your School Admin to update your password.',
  });
});

authRouter.post('/change-password', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }

    if (req.auth!.role === 'admin' && resolveEnvAdminCredentials(process.env).configured) {
      res.status(400).json({
        error: 'Admin password is managed through the .env file (ADMIN_PASSWORD).',
      });
      return;
    }

    const [user] = await db.select().from(users).where(eq(users.id, req.auth!.userId)).limit(1);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (!user.passwordHash || !verifyPassword(parsed.data.currentPassword, user.passwordHash)) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }
    await db
      .update(users)
      .set({ passwordHash: hashPassword(parsed.data.newPassword), updatedAt: new Date() })
      .where(eq(users.id, user.id));

    await logAudit(req, 'PASSWORD_CHANGED', 'user', String(user.id), `${user.fullName} updated account password.`);
    res.json({ message: 'Password updated securely.' });
  } catch (error) {
    console.error('Change password failed:', error);
    res.status(500).json({ error: 'Could not update password.' });
  }
});

authRouter.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [user] = await db.select().from(users).where(eq(users.id, req.auth!.userId)).limit(1);
    const [school] = await db.select().from(schools).where(eq(schools.id, req.auth!.schoolId)).limit(1);
    const [session] = await db
      .select()
      .from(academicSessions)
      .where(and(eq(academicSessions.schoolId, req.auth!.schoolId), eq(academicSessions.isCurrent, true)))
      .limit(1);

    let facultyProfile = null;
    let parentProfile = null;

    if (req.auth!.facultyProfileId) {
      const [fp] = await db
        .select()
        .from(facultyProfiles)
        .where(eq(facultyProfiles.id, req.auth!.facultyProfileId))
        .limit(1);
      facultyProfile = fp ?? null;
    }
    if (req.auth!.parentProfileId) {
      const [pp] = await db
        .select()
        .from(parentProfiles)
        .where(eq(parentProfiles.id, req.auth!.parentProfileId))
        .limit(1);
      parentProfile = pp ?? null;
    }

    res.json({
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        mobile: user.mobile,
        loginCode: user.loginCode,
        avatarUrl: user.avatarUrl,
        role: req.auth!.role,
        facultyProfileId: req.auth!.facultyProfileId,
        assignedSectionIds: req.auth!.assignedSectionIds,
        parentProfileId: req.auth!.parentProfileId,
        linkedStudentIds: req.auth!.linkedStudentIds,
        scopedStudentId: req.auth!.scopedStudentId,
      },
      facultyProfile,
      parentProfile,
      school,
      currentSession: session,
    });
  } catch (error) {
    console.error('Fetch me failed:', error);
    res.status(500).json({ error: 'Unable to load account profile.' });
  }
});
