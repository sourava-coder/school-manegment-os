import { useRef, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import type { StudentIdCardTextOverrides } from '../../types/school';

export const DEFAULT_STUDENT_ID_CARD_TEMPLATE_URL = '/student-id-card-template.png';
const LEGACY_STUDENT_ID_CARD_TEMPLATE_URL = '/student-id-card-template.jpg';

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

interface StudentIdCardStudent {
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
}

function formatCardDate(value?: string): string {
  if (!value) return '—';
  const parsed = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat('en-GB').format(parsed);
}

function safeFileName(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[^\w.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'student';
}

export function StudentIdCard({
  student,
  schoolName,
  schoolPhone = '',
  schoolEmail = '',
  templateUrl,
  textOverrides,
}: {
  student: StudentIdCardStudent;
  schoolName: string;
  schoolPhone?: string;
  schoolEmail?: string;
  templateUrl?: string | null;
  textOverrides?: Partial<StudentIdCardTextOverrides> | null;
}) {
  const cardRef = useRef<HTMLElement>(null);
  const [savingPdf, setSavingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const text = { ...DEFAULT_STUDENT_ID_CARD_TEXT, ...textOverrides };
  const cardSchoolName = text.schoolName.trim() || schoolName || 'School OS';
  const cardPhone = text.footerPhone.trim() || schoolPhone;
  const cardEmail = text.footerEmail.trim() || schoolEmail;
  const resolvedTemplateUrl =
    templateUrl === LEGACY_STUDENT_ID_CARD_TEMPLATE_URL ? DEFAULT_STUDENT_ID_CARD_TEMPLATE_URL : templateUrl;
  const headingText = text.sessionText
    ? `${text.cardHeading} (${text.sessionText})`
    : text.cardHeading;

  const rows = [
    { label: text.nameLabel, value: student.fullName, top: 29.8, compact: true, strong: true },
    {
      label: text.classSectionLabel,
      value: `${student.className || '—'} - ${student.sectionName || '—'}`,
      top: 35.8,
      compact: true,
    },
    { label: text.rollNumberLabel, value: student.rollNumber || '—', top: 41.8, compact: true },
    { label: text.admissionNumberLabel, value: student.admissionNumber || student.studentCode, top: 47.8, compact: true },
    { label: text.dateOfBirthLabel, value: formatCardDate(student.dateOfBirth), top: 53.8 },
    { label: text.bloodGroupLabel, value: student.bloodGroup || '—', top: 59.8 },
    { label: text.guardianNameLabel, value: student.parentName || '—', top: 65.8 },
    { label: text.addressLabel, value: student.address || '—', top: 71.8 },
    { label: text.phoneLabel, value: student.parentMobile || '—', top: 77.8 },
  ];

  async function handleSavePdf() {
    const card = cardRef.current;
    if (!card) {
      setPdfError('The student ID card is not ready to export.');
      return;
    }

    setSavingPdf(true);
    setPdfError(null);
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import('html2canvas'),
        import('jspdf'),
      ]);
      const images = Array.from(card.querySelectorAll('img'));
      await Promise.all(images.map((image) => image.decode()));
      const canvas = await html2canvas(card, {
        scale: 3,
        backgroundColor: '#ffffff',
        useCORS: true,
      });
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [90, 120] });
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.96), 'JPEG', 0, 0, 90, 120);
      pdf.save(`student-id-${safeFileName(student.fullName)}.pdf`);
    } catch (error) {
      console.error('Student ID card PDF export failed:', error);
      setPdfError('Could not create the PDF. Please try again or use Print → Save as PDF.');
    } finally {
      setSavingPdf(false);
    }
  }

  return (
    <div className="space-y-3">
      <article
        ref={cardRef}
        aria-label={`${student.fullName} digital student ID card`}
        className="student-id-card-print relative isolate mx-auto aspect-[3/4] w-full max-w-[560px] overflow-hidden border border-slate-200 bg-[#fdfcf7] text-slate-950 shadow-xl"
        style={{ containerType: 'inline-size' }}
      >
        <img
          src={resolvedTemplateUrl || DEFAULT_STUDENT_ID_CARD_TEMPLATE_URL}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 z-0 h-full w-full object-fill"
        />

        <div className="absolute left-[19.5%] top-[7.6%] z-10 flex h-[9.8%] w-[77%] flex-col justify-center overflow-hidden bg-[#7e1314] px-[1.4%] text-center">
          <div className="truncate text-[clamp(8px,3.8cqw,25px)] font-extrabold uppercase leading-tight tracking-wide text-white">
            {cardSchoolName}
          </div>
          <div className="truncate text-[clamp(5px,1.9cqw,13px)] font-bold leading-tight text-[#ffe28a]">
            {text.affiliation}
          </div>
        </div>
        <div className="absolute left-[19.5%] top-[19.1%] z-10 flex h-[4.3%] w-[77%] items-center justify-center overflow-hidden bg-[#f5a12b] px-[1%] text-center text-[clamp(7px,2.4cqw,16px)] font-extrabold uppercase leading-tight text-black">
          {headingText}
        </div>

        {student.photoUrl && (
          <div className="absolute left-[9.4%] top-[30.3%] z-20 h-[19.3%] w-[21.8%] overflow-hidden border border-slate-400 bg-white">
            <img src={student.photoUrl} alt={`${student.fullName}`} className="h-full w-full object-cover" />
          </div>
        )}

        {rows.map((row) => (
          <div
            key={row.top}
            className={`absolute z-10 flex items-center overflow-hidden bg-[#fdfcf7] px-[0.7%] ${
              row.compact ? 'left-[35.2%] w-[61.5%]' : 'left-[8.1%] w-[88.5%]'
            } h-[4.8%]`}
            style={{ top: `${row.top}%` }}
          >
            <span
              className={`min-w-0 shrink-0 truncate text-[clamp(6px,2.65cqw,17px)] leading-tight text-[#111111] ${
                row.compact ? 'w-[41%]' : 'w-[29%]'
              }`}
            >
              {row.label}
            </span>
            <span
              className={`min-w-0 flex-1 truncate text-[clamp(7px,2.9cqw,19px)] leading-tight text-[#16364d] ${
                row.strong ? 'font-extrabold' : 'font-bold'
              }`}
            >
              {row.value}
            </span>
          </div>
        ))}

        <div className="absolute left-[64%] top-[88.4%] z-10 flex h-[3.1%] w-[29%] items-center justify-center overflow-hidden bg-[#fdfcf7] text-center text-[clamp(6px,2.15cqw,14px)] text-black">
          {text.signatureLabel}
        </div>
        <div className="absolute left-[7.7%] top-[92.1%] z-10 flex h-[3.3%] w-[32%] items-center justify-center overflow-hidden bg-[#f5a12b] px-[1%] text-center text-[clamp(7px,2.5cqw,16px)] font-bold text-black">
          {text.sessionText.replace(/^SESSION:\s*/i, 'Session: ')}
        </div>
        <div className="absolute inset-x-0 top-[95.4%] z-10 flex h-[4.2%] items-center justify-center overflow-hidden bg-[#7e1314] px-[2%] text-center text-[clamp(6px,2.15cqw,14px)] font-medium text-white">
          {[
            cardPhone ? `Phone: ${cardPhone}` : '',
            cardEmail ? `Email: ${cardEmail}` : '',
          ]
            .filter(Boolean)
            .join('  |  ')}
        </div>
      </article>

      <div className="no-print flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={() => window.print()}
          className="clay-btn clay-btn-soft inline-flex min-h-[40px] items-center gap-2 px-4 text-xs font-bold"
        >
          <Printer className="h-4 w-4" />
          Print ID Card
        </button>
        <button
          type="button"
          onClick={handleSavePdf}
          disabled={savingPdf}
          className="clay-btn clay-btn-indigo inline-flex min-h-[40px] items-center gap-2 px-4 text-xs font-bold disabled:opacity-60"
        >
          <Download className="h-4 w-4" />
          {savingPdf ? 'Creating PDF…' : 'Save as PDF'}
        </button>
      </div>
      {pdfError && (
        <p role="alert" className="no-print text-center text-xs font-semibold text-rose-700 dark:text-rose-300">
          {pdfError}
        </p>
      )}
    </div>
  );
}
