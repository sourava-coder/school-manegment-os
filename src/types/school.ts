export type PortalRole = 'admin' | 'faculty' | 'parent';

export interface AuthUser {
  id: number;
  fullName: string;
  email: string;
  mobile: string | null;
  loginCode: string | null;
  avatarUrl: string | null;
  photoUrl?: string | null;
  role: PortalRole;
  facultyProfileId: number | null;
  assignedSectionIds: number[];
  parentProfileId: number | null;
  linkedStudentIds: number[];
  scopedStudentId?: number | null;
}

export interface SchoolConfig {
  id: number;
  name: string;
  code: string;
  logoUrl: string | null;
  address: string;
  phone: string;
  email: string;
  website: string | null;
  timings: string;
  facultyCheckInCutoff: string;
  facultyAttendanceMethod: string;
  workingDays: string[];
  holidays: Array<{ date: string; name: string }>;
  reminderScheduleDays: number[];
  upiId: string;
  upiPayeeName: string;
  bankName: string;
  bankAccountHolder: string;
  bankAccountNumber: string;
  bankIfscCode: string;
  bankBranch: string;
  idCardTemplateUrl: string | null;
  idCardTextOverrides?: Partial<StudentIdCardTextOverrides> | null;
}

export interface StudentIdCardTextOverrides {
  schoolName: string;
  affiliation: string;
  cardHeading: string;
  sessionText: string;
  nameLabel: string;
  classSectionLabel: string;
  rollNumberLabel: string;
  admissionNumberLabel: string;
  dateOfBirthLabel: string;
  bloodGroupLabel: string;
  guardianNameLabel: string;
  addressLabel: string;
  phoneLabel: string;
  signatureLabel: string;
  footerPhone: string;
  footerEmail: string;
}

export interface AcademicSession {
  id: number;
  schoolId: number;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
}

export interface ClassSectionItem {
  id: number;
  classId: number;
  name: string;
  roomNumber: string | null;
  capacity: number;
  headFacultyId: number | null;
  headFaculty: { id: number; facultyCode: string; fullName: string } | null;
  studentCount: number;
}

export interface ClassSubjectItem {
  id: number;
  classId: number;
  name: string;
  code: string;
  credits: number;
}

export interface ClassItem {
  id: number;
  name: string;
  gradeLevel: number;
  description: string | null;
  sections: ClassSectionItem[];
  subjects: ClassSubjectItem[];
}

export interface StudentRow {
  id: number;
  studentCode: string;
  admissionNumber: string;
  fullName: string;
  dateOfBirth: string;
  gender: string;
  bloodGroup: string | null;
  photoUrl: string | null;
  address: string;
  status: string;
  classId: number | null;
  className: string;
  sectionId: number | null;
  sectionName: string;
  rollNumber: number;
  parentName: string;
  parentMobile: string;
  parentEmail: string;
  attendancePercentage: number;
  pendingFee: number;
}

export interface FacultyRow {
  id: number;
  userId: number;
  facultyCode: string;
  fullName: string;
  email: string;
  avatarUrl: string | null;
  photoUrl?: string | null;
  department: string;
  qualification: string;
  designation: string;
  joiningDate: string;
  phone: string;
  address?: string | null;
  isHeadFaculty: boolean;
  performanceScore: string | null;
  status: string;
  attendanceRate: number;
  assignments: Array<{
    id: number;
    classId: number;
    className: string;
    sectionId: number;
    sectionName: string;
    subjectId: number | null;
    subjectName: string;
    isHeadFaculty: boolean;
  }>;
}

export interface FeeInvoiceRow {
  id: number;
  studentId: number;
  studentName: string;
  studentCode: string;
  className: string;
  sectionName: string;
  invoiceNumber: string;
  title: string;
  category: string;
  baseAmount: string;
  discountAmount: string;
  lateFeeAmount: string;
  totalAmount: string;
  paidAmount: string;
  pendingAmount: string;
  dueDate: string;
  status: string;
  payments: Array<{
    id: number;
    amount: string;
    paymentMethod: string;
    transactionRef: string;
    gatewayStatus: string;
    upiApp: string | null;
    upiIdUsed: string | null;
    proofScreenshotUrl?: string | null;
    approvedByRole: string | null;
    approvedAt: string | null;
    rejectionReason: string | null;
    paidAt: string;
    receiptNumber: string | null;
  }>;
}

export interface PendingPaymentApproval {
  id: number;
  invoiceId: number;
  invoiceNumber: string;
  invoiceTitle: string;
  studentId: number;
  studentName: string;
  studentCode: string;
  className: string;
  sectionName: string;
  amount: string;
  paymentMethod: string;
  upiApp: string | null;
  upiIdUsed: string | null;
  proofScreenshotUrl?: string | null;
  transactionRef: string;
  gatewayStatus: string;
  paidAt: string;
  submittedByName: string;
  approvedByName: string | null;
  approvedByRole: string | null;
  approvedAt: string | null;
  rejectionReason: string | null;
  receiptNumber: string | null;
  notes: string | null;
}

export interface ExaminationItem {
  id: number;
  classId: number;
  className: string;
  name: string;
  term: string;
  startDate: string;
  endDate: string;
  isPublished: boolean;
  marksCount: number;
  subjects: Array<{
    id: number;
    subjectId: number;
    subjectName: string;
    subjectCode: string;
    examDate: string;
    startTime: string;
    maxMarks: number;
    passingMarks: number;
  }>;
  reportCards: Array<{
    id: number;
    studentId: number;
    studentName: string;
    studentCode: string;
    totalObtained: string;
    totalMax: number;
    percentage: string;
    overallGrade: string;
    gpa: string;
    rankInSection: number | null;
    teacherRemarks: string | null;
    subjectMarks: Array<{
      subjectId: number;
      subjectName: string;
      marksObtained: number;
      maxMarks: number;
      grade: string;
      remarks: string | null;
    }>;
  }>;
}

export interface AnnouncementItem {
  id: number;
  title: string;
  body: string;
  scope: string;
  priority: string;
  authorName: string;
  targetLabel: string;
  createdAt: string;
}

export interface NotificationItem {
  id: number;
  type: string;
  title: string;
  body: string;
  studentId: number | null;
  isRead: boolean;
  createdAt: string;
}

export interface LeaveItem {
  id: number;
  requesterRole: string;
  requesterName: string;
  subjectName: string;
  studentId: number | null;
  facultyId: number | null;
  startDate: string;
  endDate: string;
  reason: string;
  status: string;
  createdAt: string;
}

export interface AuditLogItem {
  id: number;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  createdAt: string;
}

export interface ProfileChangeRequestItem {
  id: number;
  requesterRole: 'parent' | 'faculty';
  requesterName: string;
  targetType: 'student_parent' | 'faculty';
  targetLabel: string;
  targetCode: string;
  studentId: number | null;
  facultyProfileId: number | null;
  currentValues: Record<string, string>;
  requestedChanges: Record<string, string>;
  reason: string | null;
  status: 'pending' | 'approved' | 'rejected';
  reviewNote: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  createdAt: string;
}
