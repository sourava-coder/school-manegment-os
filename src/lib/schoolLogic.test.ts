import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAppLauncherHtml,
  buildFeeReminderEventKey,
  buildUpiDeepLink,
  canApproveStudentPayment,
  canFacultyAccessSection,
  canParentAccessStudent,
  classifyDueReminder,
  computeAttendanceSummary,
  computeGradeAndGpa,
  computeInvoiceTotals,
  evaluateFacultyCheckInStatus,
  formatCsvReport,
  formatInr,
  getPortalManifestHref,
  getPortalThemeColor,
  isValidDeleteAllConfirmation,
  parsePortalRoute,
  resolveDatabaseConnectionConfig,
  resolveEnvAdminCredentials,
  sanitizeAppUrl,
} from './schoolLogic.ts';

test('computeInvoiceTotals calculates discounts, late fees, partial payments, and overdue states', () => {
  const paid = computeInvoiceTotals(1200, 100, 0, 1100, '2026-12-15', '2026-12-10');
  assert.equal(paid.totalAmount, 1100);
  assert.equal(paid.pendingAmount, 0);
  assert.equal(paid.status, 'paid');

  const partial = computeInvoiceTotals(1200, 0, 0, 500, '2026-12-20', '2026-12-10');
  assert.equal(partial.pendingAmount, 700);
  assert.equal(partial.status, 'partial');

  const overdue = computeInvoiceTotals(1200, 0, 50, 200, '2026-12-01', '2026-12-10');
  assert.equal(overdue.totalAmount, 1250);
  assert.equal(overdue.pendingAmount, 1050);
  assert.equal(overdue.status, 'overdue');
});

test('computeGradeAndGpa maps percentages accurately', () => {
  assert.equal(computeGradeAndGpa(94).grade, 'A+');
  assert.equal(computeGradeAndGpa(94).gpa, 4.0);
  assert.equal(computeGradeAndGpa(76).grade, 'B+');
  assert.equal(computeGradeAndGpa(30).grade, 'F');
});

test('computeAttendanceSummary computes counts and percentages cleanly', () => {
  const summary = computeAttendanceSummary(['present', 'present', 'absent', 'leave', 'present']);
  assert.equal(summary.total, 5);
  assert.equal(summary.present, 3);
  assert.equal(summary.absent, 1);
  assert.equal(summary.leave, 1);
  assert.equal(summary.percentage, 60);

  const empty = computeAttendanceSummary([]);
  assert.equal(empty.percentage, 0);
});

test('classifyDueReminder and deduplication keys handle upcoming and overdue billing events', () => {
  assert.equal(classifyDueReminder('2026-12-10', '2026-12-10', 450), 'due_today');
  assert.equal(classifyDueReminder('2026-12-13', '2026-12-10', 450), 'upcoming');
  assert.equal(classifyDueReminder('2026-12-05', '2026-12-10', 450), 'overdue_7d');
  assert.equal(classifyDueReminder('2026-11-20', '2026-12-10', 450), 'overdue_14d');
  assert.equal(classifyDueReminder('2026-12-01', '2026-12-10', 0), null);

  assert.equal(
    buildFeeReminderEventKey(42, 'overdue_7d', '2026-12-05'),
    'inv:42:overdue_7d:2026-12-05',
  );
});

test('RBAC section-level and parent-child access checks enforce strict isolation', () => {
  assert.equal(canFacultyAccessSection('faculty', [1, 3], 1), true);
  assert.equal(canFacultyAccessSection('faculty', [1, 3], 2), false);
  assert.equal(canFacultyAccessSection('parent', [1, 3], 1), false);
  assert.equal(canFacultyAccessSection('admin', [], 99), true);

  assert.equal(canParentAccessStudent('parent', [10, 11], 10), true);
  assert.equal(canParentAccessStudent('parent', [10, 11], 12), false);
  assert.equal(canParentAccessStudent('faculty', [10], 10), false);
  assert.equal(canParentAccessStudent('admin', [], 12), true);
});

test('faculty check-in cutoff and CSV injection escaping work reliably', () => {
  assert.equal(evaluateFacultyCheckInStatus('08:10', '08:15'), 'present');
  assert.equal(evaluateFacultyCheckInStatus('08:22', '08:15'), 'late');

  const csv = formatCsvReport(['Student', 'Formula'], [['Maya, C.', '=SUM(A1:A2)']]);
  assert.equal(csv, "Student,Formula\n\"Maya, C.\",'=SUM(A1:A2)");
});

test('UPI deep link builder and payment approval RBAC enforce accurate parameters and section scope', () => {
  const link = buildUpiDeepLink({
    upiId: 'fees@example.com',
    payeeName: 'Example Organization',
    amount: 300,
    note: 'INV-2026-1201 Example Student',
    txRef: 'UPI-2026-9911',
  });
  assert.ok(link.startsWith('upi://pay?'));
  assert.ok(link.includes('pa=fees%40example.com'));
  assert.ok(link.includes('am=300.00'));
  assert.ok(link.includes('tr=UPI-2026-9911'));

  assert.equal(canApproveStudentPayment('admin', [], 10), true);
  assert.equal(canApproveStudentPayment('faculty', [21], 21), true);
  assert.equal(canApproveStudentPayment('faculty', [21], 22), false);
  assert.equal(canApproveStudentPayment('faculty', [21], null), false);
  assert.equal(canApproveStudentPayment('parent', [21], 21), false);
});

test('standalone portal routing, delete-all confirmation, and Supabase DB resolution behave accurately', () => {
  assert.equal(parsePortalRoute('/admin'), 'admin');
  assert.equal(parsePortalRoute('/faculty/'), 'faculty');
  assert.equal(parsePortalRoute('/parent'), 'parent');
  assert.equal(parsePortalRoute('/parents'), 'parent');
  assert.equal(parsePortalRoute('/'), null);
  assert.equal(parsePortalRoute('/', '?app=faculty'), 'faculty');

  assert.equal(isValidDeleteAllConfirmation('DELETE ALL'), true);
  assert.equal(isValidDeleteAllConfirmation('  delete all '), true);
  assert.equal(isValidDeleteAllConfirmation('DELETE'), false);
  assert.equal(isValidDeleteAllConfirmation(''), false);

  const supaCfg = resolveDatabaseConnectionConfig({
    SUPABASE_DATABASE_URL: 'postgresql://postgres.abc:secret@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres',
  });
  assert.equal(supaCfg.provider, 'supabase');
  assert.deepEqual(supaCfg.ssl, { rejectUnauthorized: false });

  const fallbackCfg = resolveDatabaseConnectionConfig({
    SQL_HOST: '127.0.0.1',
    SQL_USER: 'app',
    SQL_PASSWORD: 'pw',
    SQL_DB_NAME: 'school',
  });
  assert.equal(fallbackCfg.provider, 'postgres');
  assert.equal(fallbackCfg.host, '127.0.0.1');
});

test('env admin credential resolution rejects placeholders and accepts configured credentials', () => {
  assert.equal(resolveEnvAdminCredentials({}).configured, false);
  assert.equal(
    resolveEnvAdminCredentials({
      ADMIN_EMAIL: 'admin@example.com',
      ADMIN_PASSWORD: 'CHANGE_ME_STRONG_ADMIN_PASSWORD',
    }).configured,
    false,
  );
  assert.equal(
    resolveEnvAdminCredentials({
      ADMIN_EMAIL: 'admin@example.com',
      ADMIN_PASSWORD: 'short',
    }).configured,
    false,
  );

  const validEmail = resolveEnvAdminCredentials({
    ADMIN_EMAIL: 'principal@example.com',
    ADMIN_PASSWORD: 'SuperStrongPassword99!',
    ADMIN_NAME: 'Dr. Anita Rao',
  });
  assert.equal(validEmail.configured, true);
  assert.equal(validEmail.identifier, 'principal@example.com');
  assert.equal(validEmail.fullName, 'Dr. Anita Rao');

  const validAlias = resolveEnvAdminCredentials({
    ADMIN_ID: 'ADMIN-001',
    ADMIN_PASSWORD: 'SuperStrongPassword99!',
  });
  assert.equal(validAlias.configured, true);
  assert.equal(validAlias.identifier, 'ADMIN-001');

  const idTakesPrecedence = resolveEnvAdminCredentials({
    ADMIN_ID: 'PRIMARY-ADMIN',
    ADMIN_EMAIL: 'legacy@example.com',
    ADMIN_PASSWORD: 'SuperStrongPassword99!',
  });
  assert.equal(idTakesPrecedence.identifier, 'PRIMARY-ADMIN');
});

test('PWA manifest resolution, theme colors, and safe app launcher generation work securely', () => {
  assert.equal(getPortalManifestHref(null), '/manifest.webmanifest');
  assert.equal(getPortalManifestHref('admin'), '/manifest-admin.webmanifest');
  assert.equal(getPortalManifestHref('faculty'), '/manifest-faculty.webmanifest');
  assert.equal(getPortalManifestHref('parent'), '/manifest-parent.webmanifest');

  assert.equal(getPortalThemeColor(null), '#4f46e5');
  assert.equal(getPortalThemeColor('admin'), '#4f46e5');
  assert.equal(getPortalThemeColor('faculty'), '#0d9488');
  assert.equal(getPortalThemeColor('parent'), '#ea580c');

  assert.equal(sanitizeAppUrl('https://school.example.com/admin'), 'https://school.example.com/admin');
  assert.equal(sanitizeAppUrl('javascript:alert(1)'), '/');

  const html = buildAppLauncherHtml({
    appName: 'School <Admin> App',
    appUrl: 'https://school.example.com/admin',
    themeColor: '#4f46e5',
    description: 'Manage "classes" & fees',
  });
  assert.ok(html.includes('School &lt;Admin&gt; App'));
  assert.ok(html.includes('Manage &quot;classes&quot; &amp; fees'));
  assert.ok(html.includes('https://school.example.com/admin'));
  assert.ok(!html.includes('<Admin>'));
});

test('single-student login scope, payment proof image validation, and receipt extraction enforce strict safety', async () => {
  const { isValidPaymentProofImage, resolveSingleStudentScope, extractReceiptNumber } = await import('./schoolLogic.ts');

  // Strict single-student isolation
  assert.deepEqual(resolveSingleStudentScope([10, 11, 12], 11), [11]);
  assert.deepEqual(resolveSingleStudentScope([10, 11, 12], null), [10]);
  assert.deepEqual(resolveSingleStudentScope([10, 11, 12], 99), [10]); // unlinked student cannot be claimed
  assert.deepEqual(resolveSingleStudentScope([], 10), []);

  // Safe raster image data URL validation
  const validPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const validJpg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQE=';
  assert.equal(isValidPaymentProofImage(validPng), true);
  assert.equal(isValidPaymentProofImage(validJpg), true);
  assert.equal(isValidPaymentProofImage('data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+'), false);
  assert.equal(isValidPaymentProofImage('javascript:alert(1)'), false);
  assert.equal(isValidPaymentProofImage('https://evil.example.com/proof.png'), false);
  assert.equal(isValidPaymentProofImage(''), false);

  // Receipt extraction from notifications
  assert.equal(extractReceiptNumber('Payment Approved & Receipt RCPT-2026-4910 Issued'), 'RCPT-2026-4910');
  assert.equal(extractReceiptNumber('Attendance marked present today'), null);
});

test('formatInr formats Indian Rupees with en-IN digit grouping cleanly', () => {
  assert.equal(formatInr(125000), '₹1,25,000.00');
  assert.equal(formatInr(125000, 0), '₹1,25,000');
  assert.equal(formatInr(300), '₹300.00');
  assert.equal(formatInr('450.5'), '₹450.50');
  assert.equal(formatInr(-250), '-₹250.00');
  assert.equal(formatInr(NaN), '₹0.00');
});

test('buildProfileChangeDiff enforces strict field allowlists and extracts only changed values', async () => {
  const {
    ALLOWED_FACULTY_PROFILE_FIELDS,
    ALLOWED_STUDENT_PARENT_PROFILE_FIELDS,
    buildProfileChangeDiff,
  } = await import('./schoolLogic.ts');

  const studentDiff = buildProfileChangeDiff(
    ALLOWED_STUDENT_PARENT_PROFILE_FIELDS,
    {
      studentFullName: 'Example Student',
      bloodGroup: 'O+',
      address: '12 Pine Street',
      parentMobile: '9876543210',
    },
    {
      studentFullName: '  Maya A. Carter  ',
      bloodGroup: 'O+', // unchanged
      address: '45 Maple Avenue',
      roleId: '1', // disallowed privilege escalation field
      studentCode: 'HACK-001', // disallowed immutable ID
    },
  );

  assert.deepEqual(studentDiff.changedKeys, ['studentFullName', 'address']);
  assert.deepEqual(studentDiff.currentValues, {
    studentFullName: 'Example Student',
    address: '12 Pine Street',
  });
  assert.deepEqual(studentDiff.requestedChanges, {
    studentFullName: 'Maya A. Carter',
    address: '45 Maple Avenue',
  });
  assert.equal('roleId' in studentDiff.requestedChanges, false);
  assert.equal('studentCode' in studentDiff.requestedChanges, false);

  const noChange = buildProfileChangeDiff(
    ALLOWED_FACULTY_PROFILE_FIELDS,
    { fullName: 'Faculty One', department: 'Mathematics' },
    { fullName: 'Faculty One', department: 'Mathematics' },
  );
  assert.equal(noChange.changedKeys.length, 0);
});

test('SEO metadata, robots.txt, sitemap.xml, llm.xml, and isolated single-app Android configs are valid and strictly scoped', async () => {
  const {
    buildLlmXml,
    buildRobotsTxt,
    buildSingleAppAndroidConfig,
    buildSitemapXml,
    getPortalSeoMeta,
    injectRouteSeoAndManifest,
  } = await import('./seoAndApk.ts');

  const base = 'https://schoolos.example.edu/';

  const robots = buildRobotsTxt(base);
  assert.ok(robots.includes('User-agent: *'));
  assert.ok(robots.includes('Disallow: /api/'));
  assert.ok(robots.includes('Sitemap: https://schoolos.example.edu/sitemap.xml'));
  assert.ok(robots.includes('LLM-Manifest: https://schoolos.example.edu/llm.xml'));

  const sitemap = buildSitemapXml(base, '2026-12-10');
  assert.ok(sitemap.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(sitemap.includes('<loc>https://schoolos.example.edu/</loc>'));
  assert.ok(sitemap.includes('<loc>https://schoolos.example.edu/admin</loc>'));
  assert.ok(sitemap.includes('<loc>https://schoolos.example.edu/faculty</loc>'));
  assert.ok(sitemap.includes('<loc>https://schoolos.example.edu/parent</loc>'));

  const llm = buildLlmXml(base, '2026-12-10');
  assert.ok(llm.includes('<llm-site version="1.0"'));
  assert.ok(llm.includes('<currency code="INR" symbol="₹">Indian Rupee</currency>'));
  assert.ok(llm.includes('<androidPackageId>com.schoolos.admin</androidPackageId>'));
  assert.ok(llm.includes('<androidPackageId>com.schoolos.faculty</androidPackageId>'));
  assert.ok(llm.includes('<androidPackageId>com.schoolos.parent</androidPackageId>'));

  // Verify strict single-app Android isolation
  const parentApk = buildSingleAppAndroidConfig('parent', base);
  assert.equal(parentApk.packageId, 'com.schoolos.parent');
  assert.equal(parentApk.route, '/parent');
  assert.equal(parentApk.manifestUrl, 'https://schoolos.example.edu/manifest-parent.webmanifest');
  assert.equal(parentApk.twaManifest['startUrl'], '/parent');
  assert.equal(parentApk.twaManifest['isolatedPortalOnly'], 'parent');
  assert.ok(!JSON.stringify(parentApk.twaManifest).includes('/admin'));
  assert.ok(!JSON.stringify(parentApk.twaManifest).includes('/faculty'));

  // Verify SEO title & description length budgets + manifest isolation on HTML injection
  for (const portal of [null, 'admin', 'faculty', 'parent'] as const) {
    const seo = getPortalSeoMeta(portal, base);
    assert.ok(seo.title.length >= 30 && seo.title.length <= 60, `Title length out of budget: ${seo.title}`);
    assert.ok(
      seo.description.length >= 120 && seo.description.length <= 160,
      `Description length out of budget (${seo.description.length}): ${seo.description}`,
    );
  }

  const template = '<html><head><!-- SEO_HEAD_START --><!-- SEO_HEAD_END --></head><body></body></html>';
  const hubHtml = injectRouteSeoAndManifest(template, null, base);
  assert.ok(!hubHtml.includes('rel="manifest"'), 'Root directory must not inject a bundled all-apps manifest');
  assert.ok(hubHtml.includes('application/ld+json'));

  const facultyHtml = injectRouteSeoAndManifest(template, 'faculty', base);
  assert.ok(facultyHtml.includes('<link rel="manifest" href="/manifest-faculty.webmanifest" />'));
  assert.ok(facultyHtml.includes('<link rel="canonical" href="https://schoolos.example.edu/faculty" />'));
  assert.ok(!facultyHtml.includes('manifest-admin.webmanifest'));
  assert.ok(!facultyHtml.includes('manifest-parent.webmanifest'));
});

