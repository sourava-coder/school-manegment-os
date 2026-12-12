import type { StudentIdCardTextOverrides } from '../../types/school';
import { buildDemoIdCardTemplate, type IdCardHolder, type IdCardTemplate } from '../../lib/idCardLogic';
import { DigitalIdCardShowcase } from './DigitalIdCardView';

export const DEFAULT_STUDENT_ID_CARD_TEMPLATE_URL = '/student-id-card-template.png';
export const DEFAULT_STUDENT_ID_CARD_TEXT: StudentIdCardTextOverrides = {
  schoolName: '',
  affiliation: 'AFFILIATED TO VIDYA BHARATI / SHIKSHA VIKAS SAMITI, ODISHA',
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

export function StudentIdCard({
  student,
  schoolName,
  schoolPhone = '',
  templateUrl,
  textOverrides,
}: {
  student: {
    fullName: string;
    studentCode: string;
    admissionNumber: string;
    photoUrl: string | null;
    className: string;
    sectionName: string;
    rollNumber: number;
    dateOfBirth?: string;
    bloodGroup?: string | null;
    parentName?: string;
    parentMobile?: string;
    address?: string;
  };
  schoolName: string;
  schoolPhone?: string;
  schoolEmail?: string;
  templateUrl?: string | null;
  textOverrides?: Partial<StudentIdCardTextOverrides> | null;
}) {
  const demo = buildDemoIdCardTemplate('student', { name: schoolName, phone: schoolPhone });
  const template: IdCardTemplate = {
    ...demo,
    schoolTitle: textOverrides?.schoolName?.trim() || schoolName || demo.schoolTitle,
    schoolSubtitle: textOverrides?.affiliation || demo.schoolSubtitle,
    cardTitle: textOverrides?.cardHeading || demo.cardTitle,
    academicSession: textOverrides?.sessionText?.replace(/^SESSION:\s*/i, '') || demo.academicSession,
    helplinePhone: textOverrides?.footerPhone || schoolPhone || demo.helplinePhone,
    backgroundImageUrl: templateUrl && templateUrl.startsWith('/assets/') ? templateUrl : null,
  };
  const card: IdCardHolder = {
    id: 0,
    idCode: student.studentCode,
    admissionNumber: student.admissionNumber,
    fullName: student.fullName,
    photoUrl: student.photoUrl,
    dateOfBirth: student.dateOfBirth,
    bloodGroup: student.bloodGroup,
    address: student.address,
    emergencyContact: student.parentMobile,
    parentName: student.parentName,
    parentMobile: student.parentMobile,
    className: student.className,
    sectionName: student.sectionName,
    rollNumber: student.rollNumber,
  };
  return <DigitalIdCardShowcase template={template} card={card} />;
}
