import { z } from 'zod';

const idCardTextOverridesSchema = z.object({
  schoolName: z.string().trim().max(120),
  affiliation: z.string().trim().max(180),
  cardHeading: z.string().trim().max(80),
  sessionText: z.string().trim().max(60),
  nameLabel: z.string().trim().max(40),
  classSectionLabel: z.string().trim().max(40),
  rollNumberLabel: z.string().trim().max(40),
  admissionNumberLabel: z.string().trim().max(40),
  dateOfBirthLabel: z.string().trim().max(40),
  bloodGroupLabel: z.string().trim().max(40),
  guardianNameLabel: z.string().trim().max(40),
  addressLabel: z.string().trim().max(40),
  phoneLabel: z.string().trim().max(40),
  signatureLabel: z.string().trim().max(60),
  footerPhone: z.string().trim().max(50),
  footerEmail: z.string().trim().max(100),
});

export const updateIdCardConfigSchema = z.object({
  idCardTemplateUrl: z.string().max(4_000_000),
  idCardTextOverrides: idCardTextOverridesSchema,
});

function optionalConfigText(minLength: number, maxLength: number, label: string) {
  return z
    .string()
    .trim()
    .max(maxLength)
    .refine((value) => value === '' || value.length >= minLength, `${label} must be empty or at least ${minLength} characters.`);
}

export const updateSchoolSchema = z.object({
  name: z.string().trim().min(2).max(150),
  address: optionalConfigText(4, 300, 'Address'),
  phone: optionalConfigText(5, 40, 'Phone number'),
  email: z
    .string()
    .trim()
    .refine((value) => value === '' || z.string().email().safeParse(value).success, 'Enter a valid email or leave it blank.')
    .max(254),
  timings: optionalConfigText(4, 80, 'Operating hours'),
  facultyCheckInCutoff: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  facultyAttendanceMethod: z.enum(['app_verified', 'geofence', 'biometric_sync']),
  workingDays: z.array(z.string()).min(1).max(7),
  holidays: z.array(z.object({ date: z.string(), name: z.string() })).optional(),
  reminderScheduleDays: z.array(z.number().int()).optional(),
  upiId: optionalConfigText(3, 100, 'UPI ID').optional(),
  upiPayeeName: optionalConfigText(2, 120, 'UPI payee name').optional(),
  bankName: optionalConfigText(2, 120, 'Bank name').optional(),
  bankAccountHolder: optionalConfigText(2, 150, 'Account holder').optional(),
  bankAccountNumber: optionalConfigText(4, 40, 'Account number').optional(),
  bankIfscCode: optionalConfigText(4, 24, 'IFSC code').optional(),
  bankBranch: optionalConfigText(2, 120, 'Bank branch').optional(),
  idCardTemplateUrl: z.string().max(4_000_000).optional().or(z.literal('')),
  idCardTextOverrides: idCardTextOverridesSchema.optional(),
});

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const parsedDate = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === value;
  });

export const createAcademicSessionSchema = z
  .object({
    name: z.string().trim().min(4).max(20),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    isCurrent: z.boolean(),
  })
  .refine((session) => session.endDate > session.startDate, {
    message: 'End date must be after the start date.',
    path: ['endDate'],
  });
