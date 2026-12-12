import { useEffect, useState } from 'react';
import { Download, Printer, RotateCw, ShieldCheck } from 'lucide-react';
import { buildIdCardQrImageUrl, buildIdCardVerificationUrl, getIdCardTemplateDisplayName, type IdCardHolder, type IdCardTemplate } from '../../lib/idCardLogic';
import { exportDigitalIdCardPng } from '../../lib/idCardCanvasExport';

function Qr({ payload, size = 78, color }: { payload: string; size?: number; color: string }) {
  const qrUrl = buildIdCardQrImageUrl(payload, Math.max(256, size * 4), color);
  return (
    <img src={qrUrl} alt="Digital ID verification QR code" className="rounded-md border bg-white object-contain" style={{ width: size, height: size, borderColor: `${color}55` }} />
  );
}

function initials(name: string) {
  return name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase();
}

export function DigitalIdCardView({ template, card, side: initialSide = 'front' }: { template: IdCardTemplate; card: IdCardHolder; side?: 'front' | 'back' }) {
  const [side, setSide] = useState<'front' | 'back'>(initialSide);
  useEffect(() => {
    setSide(initialSide);
  }, [initialSide]);
  const landscape = template.orientation === 'landscape';
  const isFaculty = template.cardType === 'faculty';
  const payload = buildIdCardVerificationUrl(card, typeof window !== 'undefined' ? window.location.origin : 'http://localhost');
  const headerGradient = `linear-gradient(145deg, ${template.primaryColor} 0%, ${template.primaryColor} 18%, ${template.secondaryColor} 100%)`;

  if (side === 'back') {
    return (
      <article aria-label={`${card.fullName} digital back ID card`} className={`digital-id-card-face mx-auto overflow-hidden rounded-[24px] border border-slate-200/90 bg-white text-slate-950 shadow-xl ${landscape ? 'w-full max-w-[520px] min-h-[322px]' : 'w-full max-w-[340px] min-h-[536px]'}`} style={{ aspectRatio: landscape ? '520 / 322' : '340 / 536' }}>
        <div className="relative h-full bg-white">
          {template.backgroundImageUrl && <><img src={template.backgroundImageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" /><div className="absolute inset-0 bg-white/90" /></>}
          <div className="relative grid h-full grid-rows-[102px_minmax(0,1fr)_auto]">
            <header className="flex flex-col items-center justify-center px-5 text-white" style={{ background: headerGradient }}>
              <p className="text-center text-[12px] font-black uppercase leading-tight sm:text-[13px]">{template.schoolTitle}</p>
              <p className="mt-2 text-center text-[8px] font-bold uppercase tracking-[0.08em] sm:text-[9px]">Official Identity Verification &amp; Emergency Information</p>
            </header>
            <div className="min-h-0 overflow-hidden px-4 py-4">
              {template.fieldConfig.showAddress && (
                <section>
                  <p className="text-[11px] font-black uppercase" style={{ color: template.primaryColor }}>Residential Address</p>
                  <p className="mt-1 max-w-[280px] text-[11px] font-semibold leading-4 text-slate-900">{card.address || 'Address not provided'}</p>
                </section>
              )}
              <section className="mt-4">
                <p className="text-[11px] font-black uppercase" style={{ color: template.primaryColor }}>Instructions &amp; Terms</p>
                <ol className="mt-2 space-y-1.5">
                  {template.backInstructions.slice(0, 6).map((instruction, index) => (
                    <li key={`${instruction}-${index}`} className="flex items-start gap-1 text-[9px] leading-[13px] text-slate-950">
                      <span className="min-w-[11px] font-black">{index + 1}.</span>
                      <span>{instruction}</span>
                    </li>
                  ))}
                </ol>
              </section>
            </div>
            <footer>
              <div className="flex justify-center pb-1">
                <div className="rounded border border-slate-200 bg-white p-1 shadow-sm"><Qr payload={payload} size={54} color={template.primaryColor} /></div>
              </div>
              <div className="pb-1 px-3 text-center">
                <p className="text-[8px] font-bold text-slate-700">{template.schoolAddress || template.schoolTitle}</p>
                <p className="mt-1 whitespace-nowrap text-[8px] font-black uppercase" style={{ color: template.primaryColor }}>
                  School Helpline: {template.helplinePhone || '—'} <span className="mx-1 text-slate-400">•</span> ID: {card.idCode}
                </p>
              </div>
              <div className="h-8" style={{ backgroundColor: template.secondaryColor }} />
            </footer>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article aria-label={`${card.fullName} digital front ID card`} className={`digital-id-card-face mx-auto overflow-hidden rounded-[24px] border border-slate-200/90 bg-white text-slate-950 shadow-xl ${landscape ? 'w-full max-w-[520px] min-h-[322px]' : 'w-full max-w-[340px] min-h-[536px] h-[536px]'}`} style={{ aspectRatio: landscape ? '520 / 322' : '340 / 536' }}>
      <div className="relative h-full bg-white">
        {template.backgroundImageUrl ? <><img src={template.backgroundImageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" /><div className="absolute inset-0 bg-white/68" /></> : (
          <svg className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.045]" viewBox="0 0 340 536" aria-hidden="true">
            <g fill="none" stroke={template.primaryColor} strokeWidth="1">{Array.from({ length: 7 }).map((_, i) => <rect key={i} x={110 - i * 5} y={235 - i * 5} width={120 + i * 10} height={120 + i * 10} rx="12" transform={`rotate(${i * 12} 170 295)`} />)}</g>
          </svg>
        )}

        {landscape ? (
          <div className="relative flex h-full flex-col">
            <header className="flex h-[78px] shrink-0 items-center gap-3 px-4 text-white" style={{ background: headerGradient, borderBottom: `4px solid ${template.accentColor}` }}>
              {template.logoUrl ? <img src={template.logoUrl} alt="" className="h-12 w-12 rounded-xl object-cover ring-2 ring-white/90" /> : <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/15 text-lg font-black">S</div>}
              <div className="min-w-0 flex-1"><p className="truncate text-[13px] font-black uppercase">{template.schoolTitle}</p><p className="mt-0.5 truncate text-[8px] uppercase opacity-90">{template.schoolSubtitle}</p></div>
              <div className="rounded-full px-3 py-1.5 text-[7px] font-black text-slate-950" style={{ backgroundColor: template.accentColor }}>{template.cardTitle}</div>
            </header>
            <div className="grid flex-1 grid-cols-[112px_1fr_92px] gap-3 px-4 py-4">
              <div className="h-[132px] overflow-hidden rounded-2xl border-4 border-white bg-slate-100 shadow">{card.photoUrl ? <img src={card.photoUrl} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-2xl font-black" style={{ color: template.primaryColor }}>{initials(card.fullName)}</div>}</div>
              <div className="min-w-0"><p className="truncate text-[16px] font-black">{card.fullName}</p><span className="mt-1 inline-block rounded-md px-2 py-1 font-mono text-[10px] font-bold" style={{ color: template.primaryColor, backgroundColor: `${template.secondaryColor}18` }}>{card.idCode}</span><p className="mt-2 text-[9px] font-bold">{isFaculty ? `${card.designation || 'Faculty'} · ${card.department || 'Department'}` : `Class ${card.className || '—'} · Section ${card.sectionName || '—'}`}</p><p className="mt-1 text-[8px] text-slate-600">{isFaculty ? `Qualification: ${card.qualification || '—'}` : `Roll No: ${card.rollNumber ?? '—'} · Adm: ${card.admissionNumber || card.idCode}`}</p></div>
              <div className="flex flex-col items-center">{template.fieldConfig.showQrCode && <Qr payload={payload} size={74} color={template.primaryColor} />}<p className="mt-2 text-center font-serif text-[9px] italic text-slate-800">{template.principalName}</p></div>
            </div>
            <footer className="flex h-8 shrink-0 items-center justify-between px-4 text-[8px] font-bold text-white" style={{ backgroundColor: template.primaryColor }}><span>VALID UPTO: {template.validUntil}</span><span className="font-mono">HELPLINE: {template.helplinePhone}</span></footer>
          </div>
        ) : (
          <div className="relative flex h-full flex-col">
            <header className="relative h-[136px] shrink-0 px-5 pt-3 text-white" style={{ background: headerGradient, borderBottom: `4px solid ${template.accentColor}`, borderBottomLeftRadius: '50% 18px', borderBottomRightRadius: '50% 18px' }}>
              <div className="absolute left-1/2 top-2 h-3 w-14 -translate-x-1/2 rounded-full bg-white/30" />
              <div className="mt-10 flex items-center gap-3">
                {template.logoUrl ? <img src={template.logoUrl} alt="" className="h-11 w-11 rounded-xl bg-white object-contain p-1 ring-2 ring-white/90" /> : <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 text-lg font-black ring-2 ring-white/90">S</div>}
                <div className="min-w-0"><p className="truncate text-[13px] font-black uppercase leading-tight">{template.schoolTitle}</p><p className="mt-1 truncate text-[7px] font-bold uppercase tracking-[0.08em] text-white/90">{template.schoolSubtitle}</p></div>
              </div>
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-5 py-2 text-[8px] font-black text-slate-950" style={{ backgroundColor: template.accentColor }}>{template.cardTitle}</div>
            </header>

            <div className="absolute left-1/2 top-[124px] z-20 flex h-[112px] w-[112px] -translate-x-1/2 items-center justify-center rounded-full border-[4px] bg-white p-1 shadow-md" style={{ borderColor: template.secondaryColor }}>
              {card.photoUrl ? <img src={card.photoUrl} alt="" className="h-full w-full rounded-full object-cover" /> : <div className="flex h-full w-full items-center justify-center rounded-full text-3xl font-black" style={{ backgroundColor: '#eef2ff', color: template.primaryColor }}>{initials(card.fullName)}</div>}
            </div>

            <div className="absolute left-0 right-0 top-[238px] z-10 h-[88px] text-center">
              <p className="truncate px-4 text-[20px] font-black leading-tight">{card.fullName}</p>
              <span className="mt-1 inline-block min-w-[138px] rounded-md px-3 py-1 font-mono text-[12px] font-black" style={{ color: template.primaryColor, backgroundColor: '#eef2ff' }}>{card.idCode}</span>
              <p className="mt-1 truncate px-3 text-[10px] font-black text-slate-800">{isFaculty ? `${card.designation || 'Faculty'} · ${card.department || 'Department'}` : `Class ${card.className || '—'} · Section ${card.sectionName || '—'}`}</p>
              <p className="mt-0.5 truncate px-3 text-[9px] font-semibold text-slate-600">{isFaculty ? `Qualification: ${card.qualification || '—'}` : `Roll No: ${card.rollNumber ?? '—'} · Adm: ${card.admissionNumber || card.idCode}`}</p>
            </div>

            <div className="absolute left-4 right-4 top-[328px] h-[104px] overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/95 px-4 py-2.5">
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[9px]">
                {template.fieldConfig.showParentOrDepartment && <div className="min-w-0"><p className="text-[7px] font-black uppercase tracking-wide text-slate-500">{isFaculty ? 'Qualification' : 'Parent / Guardian'}</p><p className="truncate font-black">{isFaculty ? card.qualification || '—' : card.parentName || '—'}</p></div>}
                {template.fieldConfig.showDob && <div className="min-w-0"><p className="text-[7px] font-black uppercase tracking-wide text-slate-500">{isFaculty ? 'Joining Date' : 'Date of Birth'}</p><p className="truncate font-black">{isFaculty ? card.joiningDate || '—' : card.dateOfBirth || '—'}</p></div>}
                {template.fieldConfig.showBloodGroup && <div className="min-w-0"><p className="text-[7px] font-black uppercase tracking-wide text-slate-500">Blood Group</p><p className="truncate font-black">{card.bloodGroup || '—'}</p></div>}
                {template.fieldConfig.showEmergencyContact && <div className="min-w-0"><p className="text-[7px] font-black uppercase tracking-wide text-slate-500">Emergency No.</p><p className="truncate font-black">{card.emergencyContact || card.parentMobile || '—'}</p></div>}
                <div className="col-span-2 min-w-0"><p className="text-[7px] font-black uppercase tracking-wide text-slate-500">Academic Session</p><p className="truncate font-black">{template.academicSession}</p></div>
              </div>
            </div>

            <div className="absolute bottom-[40px] left-5 right-5 z-10 flex h-[64px] items-end justify-between">
              <div className="w-[120px] text-center">
                {template.signatureImageUrl ? <img src={template.signatureImageUrl} alt="" className="mx-auto h-9 w-28 object-contain" /> : <><p className="border-b border-slate-900 font-serif text-[13px] italic leading-tight" style={{ color: template.primaryColor }}>{template.principalName}</p><p className="mt-1 text-[7px] font-bold">{template.principalTitle}</p></>}
              </div>
              {template.fieldConfig.showQrCode && <Qr payload={payload} size={64} color={template.primaryColor} />}
            </div>
            <footer className="absolute bottom-0 left-0 right-0 flex h-8 items-center justify-between px-4 text-[8px] font-black text-white" style={{ backgroundColor: template.primaryColor }}><span>VALID UPTO: {template.validUntil}</span><span>HELPLINE: {template.helplinePhone}</span></footer>
          </div>
        )}
      </div>
    </article>
  );
}

export function DigitalIdCardShowcase({ template, card, accentBtnClass = 'clay-btn-indigo', showTopBar = true }: { template: IdCardTemplate; card: IdCardHolder; accentBtnClass?: string; showTopBar?: boolean }) {
  const [side, setSide] = useState<'front' | 'back'>('front');
  return (
    <div className="space-y-3">
      {showTopBar && (
        <div className="no-print flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300"><ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" /><span className="truncate">{getIdCardTemplateDisplayName(template.templateName)}</span></div>
          <div className="flex shrink-0 gap-2">
            <button type="button" onClick={() => setSide('front')} className={`clay-btn min-h-[38px] px-3 text-xs font-bold ${side === 'front' ? accentBtnClass : 'clay-btn-soft'}`}>Front Side</button>
            <button type="button" onClick={() => setSide('back')} className={`clay-btn min-h-[38px] px-3 text-xs font-bold ${side === 'back' ? accentBtnClass : 'clay-btn-soft'}`}>Back Side</button>
          </div>
        </div>
      )}
      <DigitalIdCardView template={template} card={card} side={side} />
      <div className="no-print flex flex-wrap items-center justify-center gap-2.5">
        <button type="button" onClick={() => setSide(side === 'front' ? 'back' : 'front')} className="clay-btn clay-btn-soft inline-flex min-h-[38px] items-center gap-1 px-3 text-xs font-bold"><RotateCw className="h-4 w-4" />Flip to {side === 'front' ? 'Back' : 'Front'}</button>
        <button type="button" onClick={() => void exportDigitalIdCardPng(template, card, side)} className={`clay-btn inline-flex min-h-[38px] items-center gap-1 px-3 text-xs font-bold ${accentBtnClass}`}><Download className="h-4 w-4" />Download {side === 'front' ? 'Front' : 'Back'} PNG</button>
        <button type="button" onClick={() => window.print()} className="clay-btn clay-btn-soft inline-flex min-h-[38px] items-center gap-1 px-3 text-xs font-bold"><Printer className="h-4 w-4" />Print ID</button>
      </div>
      <p className="no-print text-center text-[10px] font-semibold text-slate-500">Official Digital {template.cardType === 'student' ? 'Student' : 'Faculty'} ID generated automatically from your School Admin&apos;s active template.</p>
    </div>
  );
}
