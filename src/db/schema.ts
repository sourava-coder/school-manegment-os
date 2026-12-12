import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export interface IdCardFieldConfig {
  showQrCode: boolean;
  showBloodGroup: boolean;
  showDob: boolean;
  showEmergencyContact: boolean;
  showAddress: boolean;
  showParentOrDepartment: boolean;
  showSignature: boolean;
}

// 1. Schools
export const schools = pgTable('schools', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  code: text('code').notNull().unique(),
  logoUrl: text('logo_url'),
  address: text('address').notNull(),
  phone: text('phone').notNull(),
  email: text('email').notNull(),
  website: text('website'),
  timings: text('timings').notNull().default('08:00 AM - 02:30 PM'),
  facultyCheckInCutoff: text('faculty_check_in_cutoff').notNull().default('08:15'),
  facultyAttendanceMethod: text('faculty_attendance_method').notNull().default('app_verified'),
  workingDays: jsonb('working_days').$type<string[]>().notNull().default(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']),
  holidays: jsonb('holidays').$type<Array<{ date: string; name: string }>>().notNull().default([]),
  reminderScheduleDays: jsonb('reminder_schedule_days').$type<number[]>().notNull().default([3, 0, -7]),
  upiId: text('upi_id').notNull().default(''),
  upiPayeeName: text('upi_payee_name').notNull().default(''),
  bankName: text('bank_name').notNull().default('State Bank of India'),
  bankAccountHolder: text('bank_account_holder').notNull().default(''),
  bankAccountNumber: text('bank_account_number').notNull().default(''),
  bankIfscCode: text('bank_ifsc_code').notNull().default(''),
  bankBranch: text('bank_branch').notNull().default(''),
  idCardTemplateUrl: text('id_card_template_url'),
  idCardTextOverrides: jsonb('id_card_text_overrides').$type<Record<string, string>>().notNull().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const idCardTemplates = pgTable(
  'id_card_templates',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id').references(() => schools.id).notNull(),
    cardType: text('card_type').notNull(),
    templateName: text('template_name').notNull(),
    orientation: text('orientation').notNull().default('portrait'),
    layoutStyle: text('layout_style').notNull().default('demo_crest'),
    primaryColor: text('primary_color').notNull(),
    secondaryColor: text('secondary_color').notNull(),
    accentColor: text('accent_color').notNull(),
    schoolTitle: text('school_title').notNull(),
    schoolSubtitle: text('school_subtitle').notNull(),
    cardTitle: text('card_title').notNull(),
    academicSession: text('academic_session').notNull(),
    validUntil: text('valid_until').notNull(),
    schoolAddress: text('school_address').notNull(),
    helplinePhone: text('helpline_phone').notNull(),
    principalName: text('principal_name').notNull(),
    principalTitle: text('principal_title').notNull(),
    logoUrl: text('logo_url'),
    backgroundImageUrl: text('background_image_url'),
    signatureImageUrl: text('signature_image_url'),
    backInstructions: jsonb('back_instructions').$type<string[]>().notNull().default([]),
    fieldConfig: jsonb('field_config').$type<IdCardFieldConfig>().notNull().default({
      showQrCode: true,
      showBloodGroup: true,
      showDob: true,
      showEmergencyContact: true,
      showAddress: true,
      showParentOrDepartment: true,
      showSignature: true,
    }),
    updatedByUserId: integer('updated_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('uq_id_card_template_school_type').on(t.schoolId, t.cardType)],
);

// 2. Roles
export const roles = pgTable('roles', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(), // 'admin' | 'faculty' | 'parent'
  description: text('description').notNull(),
  permissions: jsonb('permissions').$type<string[]>().notNull().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 3. Users
export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id').references(() => schools.id).notNull(),
    roleId: integer('role_id').references(() => roles.id).notNull(),
    firebaseUid: text('firebase_uid').unique(),
    email: text('email').notNull().unique(),
    mobile: text('mobile'),
    loginCode: text('login_code').unique(), // e.g., ADM-001, FAC-2026-001
    fullName: text('full_name').notNull(),
    avatarUrl: text('avatar_url'),
    passwordHash: text('password_hash'),
    resetTokenHash: text('reset_token_hash'),
    resetTokenExpiresAt: timestamp('reset_token_expires_at'),
    isActive: boolean('is_active').notNull().default(true),
    lastLoginAt: timestamp('last_login_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('idx_users_school_role').on(t.schoolId, t.roleId),
    index('idx_users_mobile').on(t.mobile),
  ],
);

// 4. Refresh Tokens (Rotation & Revocation)
export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    familyId: text('family_id').notNull(),
    isRevoked: boolean('is_revoked').notNull().default(false),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_refresh_tokens_user').on(t.userId)],
);

// 5. Academic Sessions
export const academicSessions = pgTable(
  'academic_sessions',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id').references(() => schools.id).notNull(),
    name: text('name').notNull(), // e.g., "2026-2027"
    startDate: text('start_date').notNull(), // YYYY-MM-DD
    endDate: text('end_date').notNull(),
    isCurrent: boolean('is_current').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('uq_session_school_name').on(t.schoolId, t.name)],
);

// 6. Classes (1 to 12)
export const classes = pgTable(
  'classes',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id').references(() => schools.id).notNull(),
    name: text('name').notNull(), // e.g., "Class 10"
    gradeLevel: integer('grade_level').notNull(), // 1..12
    description: text('description'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('uq_class_school_grade').on(t.schoolId, t.gradeLevel)],
);

// 7. Faculty Profiles
export const facultyProfiles = pgTable(
  'faculty_profiles',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id').references(() => schools.id).notNull(),
    userId: integer('user_id').references(() => users.id).notNull().unique(),
    facultyCode: text('faculty_code').notNull().unique(),
    department: text('department').notNull(),
    qualification: text('qualification').notNull(),
    designation: text('designation').notNull(),
    joiningDate: text('joining_date').notNull(),
    phone: text('phone').notNull(),
    address: text('address'),
    photoUrl: text('photo_url'),
    isHeadFaculty: boolean('is_head_faculty').notNull().default(false),
    performanceScore: numeric('performance_score', { precision: 4, scale: 1 }).default('92.0'),
    status: text('status').notNull().default('active'), // active | on_leave | inactive
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('idx_faculty_school').on(t.schoolId)],
);

// 8. Sections
export const sections = pgTable(
  'sections',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id').references(() => schools.id).notNull(),
    classId: integer('class_id').references(() => classes.id).notNull(),
    name: text('name').notNull(), // A, B, C
    roomNumber: text('room_number'),
    capacity: integer('capacity').notNull().default(40),
    headFacultyId: integer('head_faculty_id').references(() => facultyProfiles.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('uq_section_class_name').on(t.classId, t.name),
    index('idx_sections_head_faculty').on(t.headFacultyId),
  ],
);

// 9. Subjects
export const subjects = pgTable(
  'subjects',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id').references(() => schools.id).notNull(),
    classId: integer('class_id').references(() => classes.id).notNull(),
    name: text('name').notNull(),
    code: text('code').notNull(),
    credits: integer('credits').notNull().default(1),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('uq_subject_class_code').on(t.classId, t.code)],
);

// 10. Faculty Assignments (Section-Level & Subject-Level Authorization)
export const facultyAssignments = pgTable(
  'faculty_assignments',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id').references(() => schools.id).notNull(),
    academicSessionId: integer('academic_session_id').references(() => academicSessions.id).notNull(),
    facultyId: integer('faculty_id').references(() => facultyProfiles.id, { onDelete: 'cascade' }).notNull(),
    classId: integer('class_id').references(() => classes.id).notNull(),
    sectionId: integer('section_id').references(() => sections.id, { onDelete: 'cascade' }).notNull(),
    subjectId: integer('subject_id').references(() => subjects.id),
    isHeadFaculty: boolean('is_head_faculty').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    index('idx_fa_faculty_section').on(t.facultyId, t.sectionId),
    uniqueIndex('uq_fa_assignment').on(t.academicSessionId, t.facultyId, t.sectionId, t.subjectId),
  ],
);

// 11. Students
export const students = pgTable(
  'students',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id').references(() => schools.id).notNull(),
    studentCode: text('student_code').notNull().unique(), // e.g., STU-2026-1001
    admissionNumber: text('admission_number').notNull().unique(),
    fullName: text('full_name').notNull(),
    dateOfBirth: text('date_of_birth').notNull(),
    gender: text('gender').notNull(), // Male | Female | Other
    bloodGroup: text('blood_group'),
    photoUrl: text('photo_url'),
    address: text('address').notNull(),
    emergencyContact: text('emergency_contact'),
    status: text('status').notNull().default('active'), // active | graduated | suspended | withdrawn
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('idx_students_school_status').on(t.schoolId, t.status)],
);

// 12. Parent Profiles
export const parentProfiles = pgTable(
  'parent_profiles',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id').references(() => schools.id).notNull(),
    userId: integer('user_id').references(() => users.id).notNull().unique(),
    fullName: text('full_name').notNull(),
    mobile: text('mobile').notNull(),
    email: text('email').notNull(),
    occupation: text('occupation'),
    address: text('address').notNull(),
    notificationPrefs: jsonb('notification_prefs')
      .$type<{ attendance: boolean; fees: boolean; exams: boolean; announcements: boolean }>()
      .notNull()
      .default({ attendance: true, fees: true, exams: true, announcements: true }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('idx_parents_mobile').on(t.mobile)],
);

// 13. Student Parent Links (Multi-Child Authorization)
export const studentParentLinks = pgTable(
  'student_parent_links',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id').references(() => students.id, { onDelete: 'cascade' }).notNull(),
    parentId: integer('parent_id').references(() => parentProfiles.id, { onDelete: 'cascade' }).notNull(),
    relationship: text('relationship').notNull().default('Guardian'), // Father | Mother | Guardian
    isPrimary: boolean('is_primary').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('uq_student_parent_link').on(t.studentId, t.parentId),
    index('idx_spl_parent').on(t.parentId),
  ],
);

// 14. Student Enrollments (Session History)
export const studentEnrollments = pgTable(
  'student_enrollments',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id').references(() => schools.id).notNull(),
    academicSessionId: integer('academic_session_id').references(() => academicSessions.id).notNull(),
    studentId: integer('student_id').references(() => students.id, { onDelete: 'cascade' }).notNull(),
    classId: integer('class_id').references(() => classes.id).notNull(),
    sectionId: integer('section_id').references(() => sections.id).notNull(),
    rollNumber: integer('roll_number').notNull(),
    status: text('status').notNull().default('enrolled'),
    enrolledAt: timestamp('enrolled_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('uq_enrollment_student_session').on(t.studentId, t.academicSessionId),
    index('idx_enrollments_section').on(t.sectionId, t.academicSessionId),
  ],
);

// 15. Student Attendance (Date-Wise & Section-Wise, Duplicate Protected)
export const studentAttendance = pgTable(
  'student_attendance',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id').references(() => schools.id).notNull(),
    academicSessionId: integer('academic_session_id').references(() => academicSessions.id).notNull(),
    studentId: integer('student_id').references(() => students.id, { onDelete: 'cascade' }).notNull(),
    classId: integer('class_id').references(() => classes.id).notNull(),
    sectionId: integer('section_id').references(() => sections.id).notNull(),
    attendanceDate: text('attendance_date').notNull(), // YYYY-MM-DD
    status: text('status').notNull(), // present | absent | leave
    remarks: text('remarks'),
    markedByUserId: integer('marked_by_user_id').references(() => users.id).notNull(),
    markedAt: timestamp('marked_at').defaultNow().notNull(),
    editedByUserId: integer('edited_by_user_id').references(() => users.id),
    editedAt: timestamp('edited_at'),
  },
  (t) => [
    uniqueIndex('uq_student_attendance_date').on(t.studentId, t.sectionId, t.attendanceDate),
    index('idx_sa_section_date').on(t.sectionId, t.attendanceDate),
    index('idx_sa_student_date').on(t.studentId, t.attendanceDate),
  ],
);

// 16. Faculty Attendance
export const facultyAttendance = pgTable(
  'faculty_attendance',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id').references(() => schools.id).notNull(),
    facultyId: integer('faculty_id').references(() => facultyProfiles.id, { onDelete: 'cascade' }).notNull(),
    attendanceDate: text('attendance_date').notNull(), // YYYY-MM-DD
    status: text('status').notNull(), // present | late | absent | leave
    checkInTime: text('check_in_time'),
    checkOutTime: text('check_out_time'),
    method: text('method').notNull().default('app_verified'),
    remarks: text('remarks'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('uq_faculty_attendance_date').on(t.facultyId, t.attendanceDate),
    index('idx_fa_date').on(t.attendanceDate),
  ],
);

// 17. Fee Structures
export const feeStructures = pgTable(
  'fee_structures',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id').references(() => schools.id).notNull(),
    academicSessionId: integer('academic_session_id').references(() => academicSessions.id).notNull(),
    classId: integer('class_id').references(() => classes.id), // null = all classes
    name: text('name').notNull(),
    category: text('category').notNull(), // monthly | admission | examination | transport | other | custom
    amount: numeric('amount', { precision: 10, scale: 2 }).notNull(),
    frequency: text('frequency').notNull().default('monthly'), // monthly | quarterly | one_time | annual
    lateFeeAmount: numeric('late_fee_amount', { precision: 10, scale: 2 }).notNull().default('0.00'),
    dueDayOfMonth: integer('due_day_of_month').notNull().default(10),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_fee_structures_class').on(t.classId, t.academicSessionId)],
);

// 18. Student Fee Invoices
export const studentFeeInvoices = pgTable(
  'student_fee_invoices',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id').references(() => schools.id).notNull(),
    academicSessionId: integer('academic_session_id').references(() => academicSessions.id).notNull(),
    studentId: integer('student_id').references(() => students.id, { onDelete: 'cascade' }).notNull(),
    feeStructureId: integer('fee_structure_id').references(() => feeStructures.id),
    invoiceNumber: text('invoice_number').notNull().unique(),
    title: text('title').notNull(),
    category: text('category').notNull(),
    billingMonth: text('billing_month'), // e.g., "2026-12"
    baseAmount: numeric('base_amount', { precision: 10, scale: 2 }).notNull(),
    discountAmount: numeric('discount_amount', { precision: 10, scale: 2 }).notNull().default('0.00'),
    lateFeeAmount: numeric('late_fee_amount', { precision: 10, scale: 2 }).notNull().default('0.00'),
    totalAmount: numeric('total_amount', { precision: 10, scale: 2 }).notNull(),
    paidAmount: numeric('paid_amount', { precision: 10, scale: 2 }).notNull().default('0.00'),
    pendingAmount: numeric('pending_amount', { precision: 10, scale: 2 }).notNull(),
    dueDate: text('due_date').notNull(), // YYYY-MM-DD
    status: text('status').notNull().default('pending'), // pending | partial | paid | overdue
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('idx_invoices_student').on(t.studentId),
    index('idx_invoices_status_due').on(t.status, t.dueDate),
  ],
);

// 19. Fee Payments
export const feePayments = pgTable(
  'fee_payments',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id').references(() => schools.id).notNull(),
    invoiceId: integer('invoice_id').references(() => studentFeeInvoices.id, { onDelete: 'cascade' }).notNull(),
    studentId: integer('student_id').references(() => students.id).notNull(),
    amount: numeric('amount', { precision: 10, scale: 2 }).notNull(),
    paymentMethod: text('payment_method').notNull(), // card | upi | bank_transfer | cash | cheque
    transactionRef: text('transaction_ref').notNull().unique(),
    gatewayStatus: text('gateway_status').notNull().default('verified'), // pending_approval | verified | rejected
    upiApp: text('upi_app'),
    upiIdUsed: text('upi_id_used'),
    proofScreenshotUrl: text('proof_screenshot_url'),
    recordedByUserId: integer('recorded_by_user_id').references(() => users.id).notNull(),
    approvedByUserId: integer('approved_by_user_id').references(() => users.id),
    approvedByRole: text('approved_by_role'), // admin | faculty
    approvedAt: timestamp('approved_at'),
    rejectionReason: text('rejection_reason'),
    paidAt: timestamp('paid_at').defaultNow().notNull(),
    notes: text('notes'),
  },
  (t) => [index('idx_payments_invoice').on(t.invoiceId), index('idx_payments_student').on(t.studentId)],
);

// 20. Payment Receipts
export const paymentReceipts = pgTable('payment_receipts', {
  id: serial('id').primaryKey(),
  schoolId: integer('school_id').references(() => schools.id).notNull(),
  paymentId: integer('payment_id').references(() => feePayments.id, { onDelete: 'cascade' }).notNull().unique(),
  receiptNumber: text('receipt_number').notNull().unique(),
  studentId: integer('student_id').references(() => students.id).notNull(),
  amount: numeric('amount', { precision: 10, scale: 2 }).notNull(),
  issuedAt: timestamp('issued_at').defaultNow().notNull(),
});

// 21. Fee Reminders (Deduplicated Per Billing Event)
export const feeReminders = pgTable(
  'fee_reminders',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id').references(() => schools.id).notNull(),
    invoiceId: integer('invoice_id').references(() => studentFeeInvoices.id, { onDelete: 'cascade' }).notNull(),
    parentId: integer('parent_id').references(() => parentProfiles.id).notNull(),
    reminderType: text('reminder_type').notNull(), // upcoming | due_today | overdue_7d | overdue_14d
    eventKey: text('event_key').notNull().unique(), // Prevents duplicate reminders for the same billing event
    outstandingAmount: numeric('outstanding_amount', { precision: 10, scale: 2 }).notNull(),
    dueDate: text('due_date').notNull(),
    sentAt: timestamp('sent_at').defaultNow().notNull(),
    channel: text('channel').notNull().default('in_app_push'),
  },
  (t) => [index('idx_fee_reminders_invoice').on(t.invoiceId)],
);

// 22. Examinations
export const examinations = pgTable(
  'examinations',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id').references(() => schools.id).notNull(),
    academicSessionId: integer('academic_session_id').references(() => academicSessions.id).notNull(),
    classId: integer('class_id').references(() => classes.id).notNull(),
    name: text('name').notNull(), // e.g., "Mid-Term Assessment 2026"
    term: text('term').notNull(), // Term 1 | Term 2 | Annual
    startDate: text('start_date').notNull(),
    endDate: text('end_date').notNull(),
    isPublished: boolean('is_published').notNull().default(false),
    publishedAt: timestamp('published_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_exams_class_session').on(t.classId, t.academicSessionId)],
);

// 23. Examination Subjects
export const examinationSubjects = pgTable(
  'examination_subjects',
  {
    id: serial('id').primaryKey(),
    examinationId: integer('examination_id').references(() => examinations.id, { onDelete: 'cascade' }).notNull(),
    subjectId: integer('subject_id').references(() => subjects.id).notNull(),
    examDate: text('exam_date').notNull(),
    startTime: text('start_time').notNull().default('09:00 AM'),
    maxMarks: integer('max_marks').notNull().default(100),
    passingMarks: integer('passing_marks').notNull().default(35),
  },
  (t) => [uniqueIndex('uq_exam_subject').on(t.examinationId, t.subjectId)],
);

// 24. Examination Marks
export const examinationMarks = pgTable(
  'examination_marks',
  {
    id: serial('id').primaryKey(),
    examinationId: integer('examination_id').references(() => examinations.id, { onDelete: 'cascade' }).notNull(),
    subjectId: integer('subject_id').references(() => subjects.id).notNull(),
    studentId: integer('student_id').references(() => students.id, { onDelete: 'cascade' }).notNull(),
    marksObtained: numeric('marks_obtained', { precision: 6, scale: 2 }).notNull(),
    maxMarks: integer('max_marks').notNull().default(100),
    grade: text('grade').notNull(),
    remarks: text('remarks'),
    enteredByUserId: integer('entered_by_user_id').references(() => users.id).notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('uq_exam_mark').on(t.examinationId, t.subjectId, t.studentId)],
);

// 25. Report Cards
export const reportCards = pgTable(
  'report_cards',
  {
    id: serial('id').primaryKey(),
    examinationId: integer('examination_id').references(() => examinations.id, { onDelete: 'cascade' }).notNull(),
    studentId: integer('student_id').references(() => students.id, { onDelete: 'cascade' }).notNull(),
    totalObtained: numeric('total_obtained', { precision: 8, scale: 2 }).notNull(),
    totalMax: integer('total_max').notNull(),
    percentage: numeric('percentage', { precision: 5, scale: 2 }).notNull(),
    overallGrade: text('overall_grade').notNull(),
    gpa: numeric('gpa', { precision: 3, scale: 2 }).notNull(),
    rankInSection: integer('rank_in_section'),
    teacherRemarks: text('teacher_remarks'),
    generatedAt: timestamp('generated_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('uq_report_card').on(t.examinationId, t.studentId)],
);

// 26. Timetables
export const timetables = pgTable(
  'timetables',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id').references(() => schools.id).notNull(),
    academicSessionId: integer('academic_session_id').references(() => academicSessions.id).notNull(),
    sectionId: integer('section_id').references(() => sections.id, { onDelete: 'cascade' }).notNull(),
    subjectId: integer('subject_id').references(() => subjects.id).notNull(),
    facultyId: integer('faculty_id').references(() => facultyProfiles.id),
    dayOfWeek: text('day_of_week').notNull(), // Mon | Tue | Wed | Thu | Fri
    periodNumber: integer('period_number').notNull(),
    startTime: text('start_time').notNull(),
    endTime: text('end_time').notNull(),
    room: text('room'),
  },
  (t) => [index('idx_timetable_section_day').on(t.sectionId, t.dayOfWeek)],
);

// 27. Homework
export const homework = pgTable(
  'homework',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id').references(() => schools.id).notNull(),
    sectionId: integer('section_id').references(() => sections.id, { onDelete: 'cascade' }).notNull(),
    subjectId: integer('subject_id').references(() => subjects.id).notNull(),
    facultyId: integer('faculty_id').references(() => facultyProfiles.id).notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    dueDate: text('due_date').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_homework_section').on(t.sectionId)],
);

// 28. Announcements
export const announcements = pgTable(
  'announcements',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id').references(() => schools.id).notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    scope: text('scope').notNull().default('all_school'), // all_school | class | section | faculty_only | individual_parent
    targetClassId: integer('target_class_id').references(() => classes.id),
    targetSectionId: integer('target_section_id').references(() => sections.id),
    targetUserId: integer('target_user_id').references(() => users.id),
    priority: text('priority').notNull().default('normal'), // normal | important | urgent
    createdByUserId: integer('created_by_user_id').references(() => users.id).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_announcements_scope').on(t.scope, t.createdAt)],
);

// 29. Notifications
export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id').references(() => schools.id).notNull(),
    recipientUserId: integer('recipient_user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    studentId: integer('student_id').references(() => students.id, { onDelete: 'set null' }),
    type: text('type').notNull(), // attendance_marked | attendance_absent | fee_due | fee_overdue | payment_success | exam_published | notice | message | leave_update
    title: text('title').notNull(),
    body: text('body').notNull(),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_notifications_recipient').on(t.recipientUserId, t.isRead)],
);

// 30. Leave Requests (Both Student Leave from Parents and Faculty Leave)
export const leaveRequests = pgTable(
  'leave_requests',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id').references(() => schools.id).notNull(),
    requesterUserId: integer('requester_user_id').references(() => users.id).notNull(),
    requesterRole: text('requester_role').notNull(), // parent | faculty
    studentId: integer('student_id').references(() => students.id, { onDelete: 'cascade' }),
    facultyId: integer('faculty_id').references(() => facultyProfiles.id, { onDelete: 'cascade' }),
    startDate: text('start_date').notNull(),
    endDate: text('end_date').notNull(),
    reason: text('reason').notNull(),
    status: text('status').notNull().default('pending'), // pending | approved | rejected
    reviewedByUserId: integer('reviewed_by_user_id').references(() => users.id),
    reviewedAt: timestamp('reviewed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_leave_status').on(t.status, t.createdAt)],
);

// 31. Audit Logs
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id').references(() => schools.id).notNull(),
    actorUserId: integer('actor_user_id').references(() => users.id),
    actorRole: text('actor_role').notNull(),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    summary: text('summary').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_audit_created').on(t.createdAt)],
);

// 32. Profile Change Requests (Parent/Student & Faculty self-service edits requiring Admin approval)
export const profileChangeRequests = pgTable(
  'profile_change_requests',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id').references(() => schools.id).notNull(),
    requesterUserId: integer('requester_user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    requesterRole: text('requester_role').notNull(), // 'parent' | 'faculty'
    targetType: text('target_type').notNull(), // 'student_parent' | 'faculty'
    studentId: integer('student_id').references(() => students.id, { onDelete: 'cascade' }),
    parentProfileId: integer('parent_profile_id').references(() => parentProfiles.id, { onDelete: 'cascade' }),
    facultyProfileId: integer('faculty_profile_id').references(() => facultyProfiles.id, { onDelete: 'cascade' }),
    currentValues: jsonb('current_values').$type<Record<string, string>>().notNull(),
    requestedChanges: jsonb('requested_changes').$type<Record<string, string>>().notNull(),
    reason: text('reason'),
    status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected'
    reviewNote: text('review_note'),
    reviewedByUserId: integer('reviewed_by_user_id').references(() => users.id),
    reviewedAt: timestamp('reviewed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    index('idx_profile_req_school_status').on(t.schoolId, t.status, t.createdAt),
    index('idx_profile_req_requester').on(t.requesterUserId, t.createdAt),
  ],
);
