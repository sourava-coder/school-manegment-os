export type InvoiceStatus = 'paid' | 'partial' | 'pending' | 'overdue';
export type ReminderType = 'upcoming' | 'due_today' | 'overdue_7d' | 'overdue_14d';
export type AttendanceStatus = 'present' | 'absent' | 'leave';
export type UserRoleName = 'admin' | 'faculty' | 'parent';

export interface InvoiceComputation {
  totalAmount: number;
  pendingAmount: number;
  status: InvoiceStatus;
}

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Formats a numeric or string amount in Indian Rupees (INR / ₹) using Indian
 * digit grouping (en-IN, e.g. ₹1,25,000.00 or ₹450).
 */
export function formatInr(value: number | string | null | undefined, decimals = 2): string {
  const num = Number(value);
  const safe = Number.isFinite(num) ? num : 0;
  const isNegative = safe < 0;
  const abs = Math.abs(safe);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(abs);
  return `${isNegative ? '-' : ''}₹${formatted}`;
}

export function computeInvoiceTotals(
  baseAmount: number,
  discountAmount: number,
  lateFeeAmount: number,
  paidAmount: number,
  dueDate: string,
  todayDate: string,
): InvoiceComputation {
  const safeBase = Math.max(0, Number(baseAmount) || 0);
  const safeDiscount = Math.max(0, Math.min(safeBase, Number(discountAmount) || 0));
  const safeLate = Math.max(0, Number(lateFeeAmount) || 0);
  const totalAmount = roundCurrency(safeBase - safeDiscount + safeLate);
  const safePaid = Math.max(0, Math.min(totalAmount, Number(paidAmount) || 0));
  const pendingAmount = roundCurrency(Math.max(0, totalAmount - safePaid));

  let status: InvoiceStatus = 'pending';
  if (pendingAmount <= 0) {
    status = 'paid';
  } else if (dueDate < todayDate) {
    status = 'overdue';
  } else if (safePaid > 0) {
    status = 'partial';
  }

  return { totalAmount, pendingAmount, status };
}

export interface GradeComputation {
  grade: string;
  gpa: number;
  remarks: string;
}

export function computeGradeAndGpa(percentage: number): GradeComputation {
  const pct = Math.max(0, Math.min(100, Number(percentage) || 0));
  if (pct >= 90) return { grade: 'A+', gpa: 4.0, remarks: 'Outstanding academic excellence' };
  if (pct >= 80) return { grade: 'A', gpa: 3.7, remarks: 'Commendable mastery and consistency' };
  if (pct >= 70) return { grade: 'B+', gpa: 3.3, remarks: 'Strong understanding across concepts' };
  if (pct >= 60) return { grade: 'B', gpa: 3.0, remarks: 'Good steady progress' };
  if (pct >= 50) return { grade: 'C', gpa: 2.3, remarks: 'Satisfactory; focus on core practice' };
  if (pct >= 35) return { grade: 'D', gpa: 1.5, remarks: 'Pass; additional academic support advised' };
  return { grade: 'F', gpa: 0.0, remarks: 'Needs remediation and parent conference' };
}

export interface AttendanceSummary {
  total: number;
  present: number;
  absent: number;
  leave: number;
  percentage: number;
}

export function computeAttendanceSummary(statuses: AttendanceStatus[]): AttendanceSummary {
  const total = statuses.length;
  let present = 0;
  let absent = 0;
  let leave = 0;
  for (const s of statuses) {
    if (s === 'present') present++;
    else if (s === 'absent') absent++;
    else if (s === 'leave') leave++;
  }
  const percentage = total === 0 ? 0 : Math.round((present / total) * 1000) / 10;
  return { total, present, absent, leave, percentage };
}

export function buildFeeReminderEventKey(
  invoiceId: number,
  reminderType: ReminderType,
  dueDate: string,
): string {
  return `inv:${invoiceId}:${reminderType}:${dueDate}`;
}

export function daysBetweenIsoDates(fromIso: string, toIso: string): number {
  const from = Date.parse(`${fromIso}T00:00:00Z`);
  const to = Date.parse(`${toIso}T00:00:00Z`);
  if (Number.isNaN(from) || Number.isNaN(to)) return 0;
  return Math.round((to - from) / 86_400_000);
}

export function classifyDueReminder(
  dueDate: string,
  todayDate: string,
  pendingAmount: number,
): ReminderType | null {
  if (pendingAmount <= 0) return null;
  const daysUntilDue = daysBetweenIsoDates(todayDate, dueDate);
  if (daysUntilDue <= -14) return 'overdue_14d';
  if (daysUntilDue < 0) return 'overdue_7d';
  if (daysUntilDue === 0) return 'due_today';
  if (daysUntilDue <= 5) return 'upcoming';
  return null;
}

export function canFacultyAccessSection(
  role: UserRoleName,
  assignedSectionIds: number[],
  targetSectionId: number,
): boolean {
  if (role === 'admin') return true;
  if (role !== 'faculty') return false;
  return assignedSectionIds.includes(targetSectionId);
}

export function canParentAccessStudent(
  role: UserRoleName,
  linkedStudentIds: number[],
  targetStudentId: number,
): boolean {
  if (role === 'admin') return true;
  if (role !== 'parent') return false;
  return linkedStudentIds.includes(targetStudentId);
}

export function evaluateFacultyCheckInStatus(checkInTimeHHMM: string, cutoffHHMM: string): 'present' | 'late' {
  return checkInTimeHHMM <= cutoffHHMM ? 'present' : 'late';
}

export function escapeCsvCell(value: unknown): string {
  let str = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatCsvReport(headers: string[], rows: Array<Array<unknown>>): string {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const dataLines = rows.map((row) => row.map(escapeCsvCell).join(','));
  return [headerLine, ...dataLines].join('\n');
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function buildUpiDeepLink(params: {
  upiId: string;
  payeeName: string;
  amount: number;
  note: string;
  txRef?: string;
}): string {
  const query = new URLSearchParams({
    pa: params.upiId.trim(),
    pn: params.payeeName.trim(),
    am: roundCurrency(Math.max(0, params.amount)).toFixed(2),
    cu: 'INR',
    tn: params.note.trim().slice(0, 80),
  });
  if (params.txRef) {
    query.set('tr', params.txRef.trim());
  }
  return `upi://pay?${query.toString()}`;
}

export function canApproveStudentPayment(
  role: UserRoleName,
  assignedSectionIds: number[],
  studentSectionId: number | null,
): boolean {
  if (role === 'admin') return true;
  if (role !== 'faculty' || !studentSectionId) return false;
  return assignedSectionIds.includes(studentSectionId);
}

export function parsePortalRoute(pathname: string, search = ''): UserRoleName | null {
  const cleanPath = (pathname || '/').trim().toLowerCase().replace(/\/+$/, '') || '/';
  if (cleanPath === '/admin' || cleanPath.startsWith('/admin/')) return 'admin';
  if (cleanPath === '/faculty' || cleanPath.startsWith('/faculty/')) return 'faculty';
  if (
    cleanPath === '/parent' ||
    cleanPath.startsWith('/parent/') ||
    cleanPath === '/parents' ||
    cleanPath.startsWith('/parents/')
  ) {
    return 'parent';
  }
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const appParam = params.get('app')?.toLowerCase();
  if (appParam === 'admin' || appParam === 'faculty' || appParam === 'parent') {
    return appParam;
  }
  return null;
}

export function isValidDeleteAllConfirmation(input: string): boolean {
  return input.trim().toUpperCase() === 'DELETE ALL';
}

export interface ResolvedDatabaseConfig {
  provider: 'supabase' | 'postgres';
  connectionString?: string;
  host?: string;
  user?: string;
  password?: string;
  database?: string;
  ssl: boolean | { rejectUnauthorized: boolean };
}

export function resolveDatabaseConnectionConfig(
  env: Record<string, string | undefined>,
): ResolvedDatabaseConfig {
  const supabaseUrl = env['SUPABASE_DATABASE_URL']?.trim() || env['DATABASE_URL']?.trim();
  if (supabaseUrl && !supabaseUrl.includes('YOUR_PROJECT_REF')) {
    const isLocal =
      supabaseUrl.includes('localhost') ||
      supabaseUrl.includes('127.0.0.1');
    return {
      provider: 'supabase',
      connectionString: supabaseUrl,
      ssl: isLocal ? false : { rejectUnauthorized: false },
    };
  }

  return {
    provider: 'postgres',
    host: env['SQL_HOST'],
    user: env['SQL_USER'],
    password: env['SQL_PASSWORD'],
    database: env['SQL_DB_NAME'],
    ssl: false,
  };
}

export interface ResolvedEnvAdmin {
  configured: boolean;
  identifier?: string;
  password?: string;
  fullName?: string;
}

const ENV_PLACEHOLDER_PATTERN = /^(change_?me|your_|my_|example|placeholder)/i;

export function resolveEnvAdminCredentials(
  env: Record<string, string | undefined>,
): ResolvedEnvAdmin {
  const identifier = (env['ADMIN_EMAIL'] || env['ADMIN_ID'] || '').trim();
  const password = (env['ADMIN_PASSWORD'] || '').trim();
  const fullName = (env['ADMIN_NAME'] || '').trim() || 'School Principal';

  if (!identifier || !password || password.length < 6) {
    return { configured: false };
  }
  if (ENV_PLACEHOLDER_PATTERN.test(identifier) || ENV_PLACEHOLDER_PATTERN.test(password)) {
    return { configured: false };
  }

  return {
    configured: true,
    identifier,
    password,
    fullName,
  };
}

export function shouldRequireAdminSetup(
  envAdminConfigured: boolean,
  hasClaimedDbAdminPassword: boolean,
): boolean {
  if (envAdminConfigured) return false;
  return !hasClaimedDbAdminPassword;
}

export function getPortalManifestHref(portal: UserRoleName | null): string {
  if (portal === 'admin') return '/manifest-admin.webmanifest';
  if (portal === 'faculty') return '/manifest-faculty.webmanifest';
  if (portal === 'parent') return '/manifest-parent.webmanifest';
  return '/manifest.webmanifest';
}

export function getPortalThemeColor(portal: UserRoleName | null): string {
  if (portal === 'faculty') return '#0d9488';
  if (portal === 'parent') return '#ea580c';
  return '#4f46e5';
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeAppUrl(url: string): string {
  const trimmed = url.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return '/';
}

export function buildAppLauncherHtml(params: {
  appName: string;
  appUrl: string;
  themeColor: string;
  description: string;
}): string {
  const safeName = escapeHtmlText(params.appName);
  const safeDesc = escapeHtmlText(params.description);
  const safeUrl = sanitizeAppUrl(params.appUrl);
  const safeUrlAttr = escapeHtmlText(safeUrl);
  const safeColor = /^#[0-9a-fA-F]{6}$/.test(params.themeColor) ? params.themeColor : '#4f46e5';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="refresh" content="0;url=${safeUrlAttr}" />
  <meta name="theme-color" content="${safeColor}" />
  <title>${safeName}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #f3efff; color: #0f172a; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; }
    .card { max-width: 420px; width: 100%; background: #ffffff; border-radius: 24px; padding: 32px; text-align: center; box-shadow: 0 20px 45px rgba(79,70,229,0.14); }
    h1 { margin: 0 0 8px; font-size: 22px; }
    p { margin: 0 0 22px; font-size: 14px; color: #475569; line-height: 1.5; }
    a { display: inline-block; background: ${safeColor}; color: #ffffff; text-decoration: none; font-weight: 700; padding: 12px 24px; border-radius: 14px; font-size: 14px; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${safeName}</h1>
    <p>${safeDesc}</p>
    <a href="${safeUrlAttr}">Open ${safeName}</a>
  </div>
  <script>window.location.replace(${JSON.stringify(safeUrl)});</script>
</body>
</html>
`;
}

const SAFE_PROOF_IMAGE_PATTERN = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=\s]+$/i;
export const MAX_PAYMENT_PROOF_LENGTH = 2_000_000;

/**
 * Strictly validates that a submitted payment proof screenshot is a safe raster image data URL
 * (JPEG, PNG, or WebP) and within safe size limits. Rejects SVG, HTML, JS, and arbitrary URLs.
 */
export function isValidPaymentProofImage(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length < 30 || trimmed.length > MAX_PAYMENT_PROOF_LENGTH) return false;
  return SAFE_PROOF_IMAGE_PATTERN.test(trimmed);
}

/**
 * Enforces strict single-student isolation for parent/student sessions.
 * Always resolves to at most ONE student ID that is verified to belong to the account.
 */
export function resolveSingleStudentScope(
  linkedStudentIds: number[],
  scopedStudentId?: number | null,
): number[] {
  const uniqueIds = Array.from(new Set(linkedStudentIds.filter((id) => Number.isInteger(id) && id > 0)));
  if (uniqueIds.length === 0) return [];
  if (scopedStudentId && uniqueIds.includes(scopedStudentId)) {
    return [scopedStudentId];
  }
  return [uniqueIds[0]];
}

/**
 * Extracts an official receipt code (e.g. RCPT-2026-4812) from a notification title or body.
 */
export function extractReceiptNumber(text: string): string | null {
  if (!text) return null;
  const match = text.match(/\bRCPT-\d{4}-\d+\b/i);
  return match ? match[0].toUpperCase() : null;
}

export const ALLOWED_STUDENT_PARENT_PROFILE_FIELDS = [
  'studentFullName',
  'dateOfBirth',
  'gender',
  'bloodGroup',
  'address',
  'emergencyContact',
  'parentFullName',
  'parentMobile',
  'parentEmail',
  'parentOccupation',
] as const;

export const ALLOWED_FACULTY_PROFILE_FIELDS = [
  'fullName',
  'phone',
  'email',
  'department',
  'qualification',
  'designation',
  'address',
] as const;

export const PROFILE_FIELD_LABELS: Record<string, string> = {
  studentFullName: 'Student Full Name',
  dateOfBirth: 'Date of Birth',
  gender: 'Gender',
  bloodGroup: 'Blood Group',
  address: 'Residential Address',
  emergencyContact: 'Emergency Contact',
  parentFullName: 'Parent / Guardian Name',
  parentMobile: 'Parent Mobile Number',
  parentEmail: 'Parent Email Address',
  parentOccupation: 'Parent Occupation',
  fullName: 'Faculty Full Name',
  phone: 'Mobile / Phone Number',
  email: 'Email Address',
  department: 'Department',
  qualification: 'Qualification',
  designation: 'Designation',
};

export interface ProfileChangeDiffResult {
  currentValues: Record<string, string>;
  requestedChanges: Record<string, string>;
  changedKeys: string[];
}

/**
 * Computes a sanitized, allowlist-filtered before/after diff for a profile
 * correction request. Only fields whose trimmed value actually differs from
 * the current database value are included.
 */
export function buildProfileChangeDiff(
  allowedFields: readonly string[],
  currentRecord: Record<string, string | null | undefined>,
  proposedRecord: Record<string, string | null | undefined>,
): ProfileChangeDiffResult {
  const currentValues: Record<string, string> = {};
  const requestedChanges: Record<string, string> = {};
  const changedKeys: string[] = [];

  for (const field of allowedFields) {
    if (!(field in proposedRecord)) continue;
    const rawProposed = proposedRecord[field];
    if (rawProposed === undefined) continue;

    const currentStr = String(currentRecord[field] ?? '').trim();
    const proposedStr = String(rawProposed ?? '').trim();

    if (proposedStr !== currentStr) {
      currentValues[field] = currentStr;
      requestedChanges[field] = proposedStr;
      changedKeys.push(field);
    }
  }

  return { currentValues, requestedChanges, changedKeys };
}



