import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { UserRoleName } from './schoolLogic.ts';
import { resolveTokenSecret } from './tokenSecrets.ts';

let accessTokenSecret: string | undefined;
let refreshTokenSecret: string | undefined;

function getAccessTokenSecret(): string {
  if (!accessTokenSecret) accessTokenSecret = resolveTokenSecret('JWT_ACCESS_SECRET');
  return accessTokenSecret;
}

function getRefreshTokenSecret(): string {
  if (!refreshTokenSecret) refreshTokenSecret = resolveTokenSecret('JWT_REFRESH_SECRET');
  return refreshTokenSecret;
}

export interface AccessTokenPayload {
  sub: number;
  role: UserRoleName;
  schoolId: number;
  email: string;
  fullName: string;
  scopedStudentId?: number | null;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function constantTimeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, getAccessTokenSecret(), { expiresIn: '2h' });
}

export function verifyAccessToken(token: string): AccessTokenPayload | null {
  try {
    const decoded = jwt.verify(token, getAccessTokenSecret()) as unknown as AccessTokenPayload;
    if (!decoded || typeof decoded.sub !== 'number') return null;
    return decoded;
  } catch {
    return null;
  }
}

export function signRefreshToken(
  userId: number,
  familyId: string,
  scopedStudentId?: number | null,
): string {
  return jwt.sign(
    {
      sub: userId,
      familyId,
      jti: crypto.randomUUID(),
      ...(scopedStudentId ? { scopedStudentId } : {}),
    },
    getRefreshTokenSecret(),
    {
      expiresIn: '7d',
    },
  );
}

export function verifyRefreshToken(
  token: string,
): { sub: number; familyId: string; jti: string; scopedStudentId?: number | null } | null {
  try {
    const decoded = jwt.verify(token, getRefreshTokenSecret()) as unknown as {
      sub: number;
      familyId: string;
      jti: string;
      scopedStudentId?: number | null;
    };
    if (!decoded || typeof decoded.sub !== 'number' || !decoded.familyId) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function generateOpaqueCode(prefix: string): string {
  const num = crypto.randomInt(1000, 9999);
  return `${prefix}-${num}`;
}
