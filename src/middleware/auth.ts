import type { NextFunction, Request, Response } from 'express';
import { asc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  facultyAssignments,
  facultyProfiles,
  parentProfiles,
  roles,
  sections,
  studentParentLinks,
  users,
} from '../db/schema.ts';
import { verifyAccessToken } from '../lib/security.ts';
import { resolveSingleStudentScope, type UserRoleName } from '../lib/schoolLogic.ts';

export interface AuthContext {
  userId: number;
  schoolId: number;
  role: UserRoleName;
  email: string;
  fullName: string;
  facultyProfileId: number | null;
  assignedSectionIds: number[];
  parentProfileId: number | null;
  linkedStudentIds: number[];
  scopedStudentId: number | null;
}

export interface AuthRequest extends Request {
  auth?: AuthContext;
}

// Sliding-window API rate limiter
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(windowMs: number, maxRequests: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${req.baseUrl}:${ip}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    bucket.count += 1;
    if (bucket.count > maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment before retrying.' });
      return;
    }
    next();
  };
}

export async function buildAuthContextForUser(
  userId: number,
  requestedScopedStudentId?: number | null,
): Promise<AuthContext | null> {
  const [row] = await db
    .select({
      userId: users.id,
      schoolId: users.schoolId,
      email: users.email,
      fullName: users.fullName,
      isActive: users.isActive,
      roleName: roles.name,
    })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .where(eq(users.id, userId))
    .limit(1);

  if (!row || !row.isActive) return null;

  const role = row.roleName as UserRoleName;
  let facultyProfileId: number | null = null;
  let assignedSectionIds: number[] = [];
  let parentProfileId: number | null = null;
  let linkedStudentIds: number[] = [];
  let scopedStudentId: number | null = null;

  if (role === 'faculty') {
    const [fp] = await db
      .select({ id: facultyProfiles.id })
      .from(facultyProfiles)
      .where(eq(facultyProfiles.userId, row.userId))
      .limit(1);
    if (fp) {
      facultyProfileId = fp.id;
      const [assignments, headSections] = await Promise.all([
        db
          .select({ sectionId: facultyAssignments.sectionId })
          .from(facultyAssignments)
          .where(eq(facultyAssignments.facultyId, fp.id)),
        db
          .select({ sectionId: sections.id })
          .from(sections)
          .where(eq(sections.headFacultyId, fp.id)),
      ]);
      assignedSectionIds = Array.from(
        new Set([...assignments.map((a) => a.sectionId), ...headSections.map((s) => s.sectionId)]),
      );
    }
  } else if (role === 'parent') {
    const [pp] = await db
      .select({ id: parentProfiles.id })
      .from(parentProfiles)
      .where(eq(parentProfiles.userId, row.userId))
      .limit(1);
    if (pp) {
      parentProfileId = pp.id;
      const links = await db
        .select({ studentId: studentParentLinks.studentId })
        .from(studentParentLinks)
        .where(eq(studentParentLinks.parentId, pp.id))
        .orderBy(asc(studentParentLinks.studentId));
      // Strict single-student session isolation: always scope to ONE verified student
      linkedStudentIds = resolveSingleStudentScope(
        links.map((l) => l.studentId),
        requestedScopedStudentId,
      );
      scopedStudentId = linkedStudentIds[0] ?? null;
    }
  }

  return {
    userId: row.userId,
    schoolId: row.schoolId,
    role,
    email: row.email,
    fullName: row.fullName,
    facultyProfileId,
    assignedSectionIds,
    parentProfileId,
    linkedStudentIds,
    scopedStudentId,
  };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Missing Bearer token.' });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Empty token.' });
    return;
  }

  const jwtPayload = verifyAccessToken(token);
  if (!jwtPayload) {
    res.status(401).json({ error: 'Session expired or invalid token. Please sign in again.' });
    return;
  }

  try {
    const ctx = await buildAuthContextForUser(jwtPayload.sub, jwtPayload.scopedStudentId);
    if (!ctx) {
      res.status(401).json({ error: 'Account is inactive or no longer exists.' });
      return;
    }
    req.auth = ctx;
    next();
  } catch (error) {
    console.error('Auth context resolution failed:', error);
    res.status(500).json({ error: 'Authentication check failed. Please retry.' });
  }
};

export function requireRole(...allowedRoles: UserRoleName[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.auth.role)) {
      res.status(403).json({ error: 'Access denied for your account role.' });
      return;
    }
    next();
  };
}

export async function logAudit(
  req: AuthRequest,
  action: string,
  entityType: string,
  entityId: string | null,
  summary: string,
  metadata?: Record<string, unknown>,
): Promise<void> {
  if (!req.auth) return;
  try {
    await db.insert(auditLogs).values({
      schoolId: req.auth.schoolId,
      actorUserId: req.auth.userId,
      actorRole: req.auth.role,
      action,
      entityType,
      entityId,
      summary,
      metadata: metadata ?? null,
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}
