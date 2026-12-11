import test from 'node:test';
import assert from 'node:assert/strict';
import { createAcademicSessionSchema, updateSchoolSchema } from './school.ts';

const validSchoolConfiguration = {
  name: 'Example School',
  address: '12 Example Road',
  phone: '9876543210',
  email: 'admin@example.test',
  timings: '08:00 AM - 02:30 PM',
  facultyCheckInCutoff: '08:15',
  facultyAttendanceMethod: 'app_verified',
  workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
  holidays: [],
  upiId: '',
  upiPayeeName: '',
  bankName: '',
  bankAccountHolder: '',
  bankAccountNumber: '',
  bankIfscCode: '',
  bankBranch: '',
  idCardTemplateUrl: '',
};

test('school settings allow empty payment details and a blank ID-card template', () => {
  assert.equal(updateSchoolSchema.safeParse(validSchoolConfiguration).success, true);
});

test('school settings allow blank contact fields but still validate non-empty email addresses', () => {
  assert.equal(
    updateSchoolSchema.safeParse({
      ...validSchoolConfiguration,
      address: '',
      phone: '',
      email: '',
      timings: '',
    }).success,
    true,
  );
  assert.equal(
    updateSchoolSchema.safeParse({
      ...validSchoolConfiguration,
      email: 'not-an-email',
    }).success,
    false,
  );
});

test('school settings reject an invalid check-in time with a field-specific issue', () => {
  const parsed = updateSchoolSchema.safeParse({
    ...validSchoolConfiguration,
    facultyCheckInCutoff: '8:15 AM',
  });
  assert.equal(parsed.success, false);
  if (!parsed.success) {
    assert.equal(parsed.error.issues[0]?.path[0], 'facultyCheckInCutoff');
  }
});

test('academic year dates must be valid and end after they start', () => {
  assert.equal(
    createAcademicSessionSchema.safeParse({
      name: '2026-2027',
      startDate: '2026-04-01',
      endDate: '2027-03-31',
      isCurrent: true,
    }).success,
    true,
  );
  assert.equal(
    createAcademicSessionSchema.safeParse({
      name: '2026-2027',
      startDate: '2027-04-01',
      endDate: '2027-03-31',
      isCurrent: true,
    }).success,
    false,
  );
});
