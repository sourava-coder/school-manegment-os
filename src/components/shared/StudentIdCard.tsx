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
  parentMobile?: string;
}

export function StudentIdCard({
  student,
  schoolName,
  templateUrl,
}: {
  student: StudentIdCardStudent;
  schoolName: string;
  templateUrl?: string | null;
}) {
  return (
    <article
      aria-label={`${student.fullName} digital student ID card`}
      className="relative isolate aspect-[1.586/1] w-full overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-br from-indigo-700 via-blue-600 to-cyan-500 text-white shadow-xl"
    >
      {templateUrl && (
        <img
          src={templateUrl}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 z-0 h-full w-full object-cover"
        />
      )}
      <div className="absolute inset-0 z-10 bg-slate-950/35" />
      <div className="absolute inset-x-[5%] top-[6%] z-20 truncate text-[clamp(0.65rem,2.2vw,1.1rem)] font-extrabold uppercase tracking-wide drop-shadow">
        {schoolName || 'School OS'}
      </div>

      <div className="absolute left-[6%] top-[21%] z-20 h-[57%] w-[22%] overflow-hidden rounded-lg border-2 border-white/90 bg-white/25 shadow-md">
        {student.photoUrl ? (
          <img src={student.photoUrl} alt={`${student.fullName}`} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-[clamp(1rem,5vw,2.5rem)] font-bold">
            {student.fullName
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((part) => part[0]?.toUpperCase())
              .join('')}
          </div>
        )}
      </div>

      <div className="absolute left-[32%] right-[5%] top-[20%] z-20 space-y-[2%] drop-shadow">
        <h2 className="truncate text-[clamp(0.72rem,2.6vw,1.35rem)] font-extrabold leading-tight">
          {student.fullName}
        </h2>
        <p className="truncate text-[clamp(0.55rem,1.7vw,0.9rem)] font-mono font-bold">
          ID: {student.studentCode}
        </p>
        <p className="truncate text-[clamp(0.5rem,1.55vw,0.82rem)]">
          {student.className} · Section {student.sectionName}
        </p>
        <p className="truncate text-[clamp(0.5rem,1.55vw,0.82rem)]">
          Roll No. {student.rollNumber || '—'}
        </p>
        {student.dateOfBirth && (
          <p className="truncate text-[clamp(0.48rem,1.4vw,0.75rem)]">
            DOB: {student.dateOfBirth}
            {student.bloodGroup ? ` · Blood: ${student.bloodGroup}` : ''}
          </p>
        )}
      </div>

      <div className="absolute inset-x-[5%] bottom-[6%] z-20 flex justify-between gap-2 border-t border-white/60 pt-[1.5%] text-[clamp(0.45rem,1.3vw,0.72rem)] font-mono font-semibold drop-shadow">
        <span className="truncate">Admission: {student.admissionNumber}</span>
        {student.parentMobile && <span className="truncate">Contact: {student.parentMobile}</span>}
      </div>
    </article>
  );
}
