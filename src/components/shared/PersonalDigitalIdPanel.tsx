import { useCallback, useEffect, useState } from 'react';
import { IdCard, RefreshCw, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { getIdCardTemplateDisplayName, type IdCardHolder, type IdCardTemplate } from '../../lib/idCardLogic';
import { DigitalIdCardShowcase } from './DigitalIdCardView';
import { StudentPhotoUploader } from './StudentPhotoUploader';

export function PersonalDigitalIdPanel({ kind }: { kind: 'student' | 'faculty' }) {
  const [template, setTemplate] = useState<IdCardTemplate | null>(null);
  const [card, setCard] = useState<IdCardHolder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const response = await apiFetch<{ template: IdCardTemplate; cardData: IdCardHolder }>('/api/id-cards/my-card');
      setTemplate(response.template);
      setCard(response.cardData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load digital ID card.');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function updatePhoto(photoUrl: string | null) {
    setBusy(true);
    try {
      await apiFetch('/api/students/me/photo', { method: 'PUT', body: { photoUrl } });
      await load();
    } finally {
      setBusy(false);
    }
  }

  if (error) return <div className="clay-card p-5 text-sm font-bold text-rose-700">{error}</div>;
  if (!template || !card) return <div className="clay-card p-5 text-sm font-bold">Loading digital ID card…</div>;

  return (
    <section className="mx-auto max-w-6xl space-y-6">
      <div className={`${kind === 'student' ? 'clay-amber' : 'clay-emerald'} p-5 sm:p-6 no-print`}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="clay-icon-well flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-amber-500 text-white">{kind === 'student' ? <IdCard className="h-6 w-6" /> : <IdCard className="h-6 w-6" />}</div>
            <div><h2 className="text-lg font-extrabold">{kind === 'student' ? 'Student Digital ID Card' : 'My Digital Faculty ID Card'}</h2><p className="mt-1 text-xs text-slate-600">Active template: {getIdCardTemplateDisplayName(template.templateName)}</p></div>
          </div>
          <div className="flex gap-2"><button type="button" onClick={() => void load()} className="clay-btn clay-btn-soft inline-flex items-center gap-2 px-3 py-2 text-xs font-bold"><RefreshCw className="h-4 w-4" />Refresh</button></div>
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-12 items-start">
        <div className="clay-card p-5 sm:p-7 lg:col-span-7"><DigitalIdCardShowcase template={template} card={card} accentBtnClass={kind === 'student' ? 'clay-btn-amber' : 'clay-btn-teal'} /></div>
        <div className="space-y-4 lg:col-span-5 no-print">
          <div className="clay-card p-5"><h3 className="mb-3 text-sm font-extrabold">{kind === 'student' ? 'Student ID Card Photo' : 'Faculty ID Card Photo'}</h3><StudentPhotoUploader photoUrl={card.photoUrl} fullName={card.fullName} onChange={kind === 'student' ? updatePhoto : async (photoUrl) => { setBusy(true); try { await apiFetch('/api/faculty/me/photo', { method: 'PUT', body: { photoUrl } }); await load(); } finally { setBusy(false); } }} accent={kind === 'student' ? 'amber' : 'indigo'} compact /><p className="mt-2 text-[10px] text-slate-500">{busy ? 'Saving photo…' : 'Photo updates immediately on this ID card.'}</p></div>
          <div className="clay-card p-5"><h3 className="flex items-center gap-2 text-sm font-extrabold"><ShieldCheck className="h-4 w-4 text-emerald-600" />Verified Cardholder Record</h3><dl className="mt-3 divide-y divide-slate-100 text-xs">{[
            ['Full Name', card.fullName],
            ['Student/Faculty ID', card.idCode],
            kind === 'student' ? ['Class & Section', `${card.className || '—'} · ${card.sectionName || '—'}`] : ['Role & Department', `${card.designation || 'Faculty'} · ${card.department || '—'}`],
            kind === 'student' ? ['Roll / Admission', `Roll ${card.rollNumber ?? '—'} · ${card.admissionNumber || card.idCode}`] : ['Assigned Sections', card.assignedSections || '—'],
            [kind === 'student' ? 'Blood Group' : 'Emergency / Phone', kind === 'student' ? card.bloodGroup || '—' : card.emergencyContact || '—'],
            ['Valid Until', template.validUntil],
          ].map(([label,value]) => <div key={label} className="flex justify-between gap-3 py-2"><dt className="text-slate-500">{label}</dt><dd className={`text-right font-bold ${label.includes('Blood') ? 'text-rose-600' : label === 'Valid Until' ? 'text-emerald-700' : 'font-mono'}`}>{value}</dd></div>)}</dl><button type="button" className={`mt-4 w-full px-3 py-2 text-xs font-bold clay-btn ${kind === 'student' ? 'clay-btn-amber' : 'clay-btn-teal'}`}>Request Detail Correction</button></div>
          <div className="clay-well clay-card p-4 text-xs text-slate-600">Submitting a Profile Correction Request updates the Digital ID Card automatically after Admin approval.</div>
        </div>
      </div>
    </section>
  );
}
