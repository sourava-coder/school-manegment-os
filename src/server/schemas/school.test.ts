import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAcademicSessionSchema,
  updateIdCardConfigSchema,
  updateSchoolSchema,
} from './school.ts';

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

test('school settings accept bounded editable ID-card text overrides', () => {
  const overrides = {
    schoolName: 'School OS',
    affiliation: '',
    cardHeading: 'STUDENT IDENTITY CARD',
    sessionText: 'SESSION: 2026-27',
    nameLabel: 'Name:',
    classSectionLabel: 'Class & Sec:',
    rollNumberLabel: 'Roll No:',
    admissionNumberLabel: 'Admission No:',
    dateOfBirthLabel: 'D.O.B:',
    bloodGroupLabel: 'Blood Group:',
    guardianNameLabel: 'Guardian:',
    addressLabel: 'Address:',
    phoneLabel: 'Phone No:',
    signatureLabel: 'Principal Signature',
    footerPhone: '',
    footerEmail: '',
  };
  const parsed = updateSchoolSchema.safeParse({
    ...validSchoolConfiguration,
    idCardTextOverrides: overrides,
  });
  assert.equal(parsed.success, true);

  const invalid = updateSchoolSchema.safeParse({
    ...validSchoolConfiguration,
    idCardTextOverrides: {
      ...overrides,
      cardHeading: 'x'.repeat(81),
    },
  });
  assert.equal(invalid.success, false);
});

test('ID card settings can be saved independently with large compressed artwork', () => {
  const overrides = {
    schoolName: 'School OS',
    affiliation: '',
    cardHeading: 'STUDENT IDENTITY CARD',
    sessionText: 'SESSION: 2026-27',
    nameLabel: 'Name:',
    classSectionLabel: 'Class & Sec:',
    rollNumberLabel: 'Roll No:',
    admissionNumberLabel: 'Admission No:',
    dateOfBirthLabel: 'D.O.B:',
    bloodGroupLabel: 'Blood Group:',
    guardianNameLabel: "Father's Name:",
    addressLabel: 'Address:',
    phoneLabel: 'Phone No:',
    signatureLabel: 'Principal Signature',
    footerPhone: '',
    footerEmail: '',
  };
  assert.equal(
    updateIdCardConfigSchema.safeParse({
      idCardTemplateUrl: `data:image/jpeg;base64,${'a'.repeat(1_500_000)}`,
      idCardTextOverrides: overrides,
    }).success,
    true,
  );
  assert.equal(
    updateIdCardConfigSchema.safeParse({
      idCardTemplateUrl: `data:image/jpeg;base64,${'a'.repeat(4_000_001)}`,
      idCardTextOverrides: overrides,
    }).success,
    false,
  );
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
