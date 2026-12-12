import { useEffect, useMemo, useState } from 'react';
import { IdCard, Palette, RotateCcw, Save, Users } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { compressStudentPhoto } from '../../lib/studentPhoto';
import type { IdCardHolder, IdCardTemplate, IdCardType } from '../../lib/idCardLogic';
import { DigitalIdCardShowcase } from '../shared/DigitalIdCardView';

interface DirectoryResponse {
  templates: { student: IdCardTemplate; faculty: IdCardTemplate };
  studentCards: IdCardHolder[];
  facultyCards: IdCardHolder[];
}

const themes = [
  ['Royal Indigo', '#312e81', '#4f46e5', '#f59e0b'],
  ['Emerald Faculty', '#115e59', '#0d9488', '#f59e0b'],
  ['Heritage Crimson', '#7f1d1d', '#b91c1c', '#fbbf24'],
  ['Navy & Sky', '#0f172a', '#0284c7', '#38bdf8'],
  ['Saffron Academy', '#9a3412', '#ea580c', '#facc15'],
] as const;

async function compressedAsset(file: File, max: number) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > max) throw new Error('Use a PNG, JPG, or WebP image within the size limit.');
  return compressStudentPhoto(file).catch(() => {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Could not read image.'));
      reader.readAsDataURL(file);
    });
  });
}

export function AdminIdCardStudio({ onFeedback }: { onFeedback: (text: string, isError?: boolean) => void }) {
  const [data, setData] = useState<DirectoryResponse | null>(null);
  const [cardType, setCardType] = useState<IdCardType>('student');
  const [mode, setMode] = useState<'designer' | 'directory'>('designer');
  const [selectedCardId, setSelectedCardId] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const response = await apiFetch<DirectoryResponse>('/api/id-cards/directory');
    setData(response);
  }
  useEffect(() => { void load().catch((error) => onFeedback(error instanceof Error ? error.message : 'Could not load ID cards.', true)); }, []);

  const template = data?.templates[cardType];
  const cards = useMemo(() => cardType === 'student' ? data?.studentCards || [] : data?.facultyCards || [], [data, cardType]);
  const previewCard = cards.find((card) => card.id === selectedCardId) || cards[0] || {
    id: 0,
    idCode: cardType === 'student' ? 'STU-PREVIEW-001' : 'FAC-PREVIEW-001',
    fullName: cardType === 'student' ? 'Preview Student' : 'Preview Faculty',
    photoUrl: null,
    className: '10',
    sectionName: 'A',
    rollNumber: 1,
    department: 'Science',
    designation: 'Senior Faculty',
  };

  function updateTemplate(patch: Partial<IdCardTemplate>) {
    if (!data || !template) return;
    setData({ ...data, templates: { ...data.templates, [cardType]: { ...template, ...patch } } });
  }

  async function upload(field: 'logoUrl' | 'backgroundImageUrl' | 'signatureImageUrl', file?: File) {
    if (!file) return;
    try {
      const value = await compressedAsset(file, 2_600_000);
      updateTemplate({ [field]: value });
    } catch (error) {
      onFeedback(error instanceof Error ? error.message : 'Could not upload image.', true);
    }
  }

  async function save() {
    if (!template) return;
    setBusy(true);
    try {
      await apiFetch(`/api/id-cards/templates/${cardType}`, { method: 'PUT', body: template });
      onFeedback(`${cardType === 'student' ? 'Student' : 'Faculty'} ID template published.`);
      await load();
    } catch (error) {
      onFeedback(error instanceof Error ? error.message : 'Could not publish template.', true);
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    setBusy(true);
    try {
      await apiFetch(`/api/id-cards/templates/${cardType}/reset-demo`, { method: 'POST' });
      onFeedback('Official ID template restored.');
      await load();
    } catch (error) {
      onFeedback(error instanceof Error ? error.message : 'Could not reset template.', true);
    } finally {
      setBusy(false);
    }
  }

  if (!data || !template) return <div className="clay-card p-6 text-sm font-bold">Loading ID card studio…</div>;

  const filtered = cards.filter((card) => `${card.fullName} ${card.idCode} ${card.className || ''} ${card.department || ''}`.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="space-y-4">
      <div className="clay-card p-4">
        <div className="clay-indigo flex flex-wrap items-center justify-between gap-3 p-5 sm:p-6">
          <div className="flex items-center gap-3"><div className="clay-icon-well flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white"><IdCard className="h-6 w-6" /></div><div><h2 className="text-lg font-extrabold">Digital ID Card Studio</h2><p className="text-xs text-slate-600">Students &amp; Faculty</p></div></div>
          <div className="flex gap-2"><button type="button" onClick={() => setMode('designer')} className={`clay-btn min-h-[40px] px-3 text-xs font-bold inline-flex items-center gap-2 ${mode === 'designer' ? 'clay-btn-indigo' : 'clay-btn-soft'}`}><Palette className="h-4 w-4" />Template Designer</button><button type="button" onClick={() => setMode('directory')} className={`clay-btn min-h-[40px] px-3 text-xs font-bold inline-flex items-center gap-2 ${mode === 'directory' ? 'clay-btn-indigo' : 'clay-btn-soft'}`}><Users className="h-4 w-4" />All Issued IDs ({(data.studentCards.length + data.facultyCards.length)})</button></div>
        </div>
      </div>
      {mode === 'directory' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2"><button type="button" onClick={() => setCardType('student')} className={`clay-btn px-3 py-2 text-xs font-bold ${cardType === 'student' ? 'clay-btn-indigo' : 'clay-btn-soft'}`}>Students</button><button type="button" onClick={() => setCardType('faculty')} className={`clay-btn px-3 py-2 text-xs font-bold ${cardType === 'faculty' ? 'clay-btn-indigo' : 'clay-btn-soft'}`}>Faculty</button><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, ID, class or department" className="clay-input min-w-64 flex-1 px-3" /></div>
          <div className="grid gap-4 xl:grid-cols-3">{filtered.map((card) => <button key={card.id} type="button" onClick={() => setSelectedCardId(card.id)} className="clay-card p-3 text-left"><div className="scale-[.58] origin-top -mb-40"><DigitalIdCardShowcase template={template} card={card} /></div><p className="text-sm font-black">{card.fullName}</p><p className="font-mono text-xs text-slate-500">{card.idCode}</p></button>)}</div>
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
          <div className="clay-card p-5 sm:p-6 space-y-5 xl:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2"><button type="button" onClick={() => setCardType('student')} className={`clay-btn px-3 py-2 text-xs font-bold ${cardType === 'student' ? 'clay-btn-indigo' : 'clay-btn-soft'}`}>Student ID Template</button><button type="button" onClick={() => setCardType('faculty')} className={`clay-btn px-3 py-2 text-xs font-bold ${cardType === 'faculty' ? 'clay-btn-teal' : 'clay-btn-soft'}`}>Faculty ID Template</button></div>
              <button type="button" disabled={busy} onClick={reset} className="clay-btn clay-btn-soft inline-flex items-center gap-2 px-3 py-2 text-xs font-bold"><RotateCcw className="h-4 w-4" />Load Official Template</button>
            </div>
            <div>
              <p className="mb-2 text-xs font-extrabold">Upload School ID Card Template &amp; Brand Assets</p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {([
                  ['backgroundImageUrl', 'School ID Template Image', 'Upload/Replace'],
                  ['logoUrl', 'School Crest / Logo', 'Upload Logo'],
                  ['signatureImageUrl', 'Principal Signature', 'Upload Sign'],
                ] as const).map(([field, label, action]) => (
                  <label key={field} className="clay-indigo block cursor-pointer p-3 text-xs font-bold">
                    <span>{label}</span>
                    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { if (field === 'backgroundImageUrl') updateTemplate({ layoutStyle: 'custom_image' }); void upload(field, event.target.files?.[0]); }} className="mt-2 block w-full text-[10px]" />
                    {template[field] && <button type="button" onClick={(event) => { event.preventDefault(); updateTemplate({ [field]: null }); }} className="mt-2 text-[10px] font-bold text-rose-600">Remove {action}</button>}
                  </label>
                ))}
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-5">{themes.map(([name, primary, secondary, accent]) => <button type="button" key={name} onClick={() => updateTemplate({ primaryColor: primary, secondaryColor: secondary, accentColor: accent })} className="rounded-xl border p-2 text-xs font-bold"><span className="mb-1 block h-5 rounded" style={{ background: `linear-gradient(90deg, ${primary}, ${secondary})` }} />{name}</button>)}</div>
            <div className="grid gap-3 sm:grid-cols-2">
              {[['primaryColor','Primary'],['secondaryColor','Secondary'],['accentColor','Accent']].map(([field,label]) => <label key={field} className="text-xs font-bold">{label}<input type="color" value={(template as any)[field]} onChange={(event) => updateTemplate({ [field]: event.target.value } as Partial<IdCardTemplate>)} className="mt-1 h-10 w-full rounded-xl" /></label>)}
              <label className="text-xs font-bold">Orientation<select value={template.orientation} onChange={(event) => updateTemplate({ orientation: event.target.value as IdCardTemplate['orientation'] })} className="clay-input mt-1 w-full px-3"><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></label>
              <label className="text-xs font-bold">Layout<select value={template.layoutStyle} onChange={(event) => updateTemplate({ layoutStyle: event.target.value as IdCardTemplate['layoutStyle'] })} className="clay-input mt-1 w-full px-3"><option value="demo_crest">Classic Crest</option><option value="royal_stripe">Royal Stripe</option><option value="modern_glass">Modern Glass</option><option value="custom_image">Custom Template Image</option></select></label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {([
                ['schoolTitle','School Title'],['schoolSubtitle','School Subtitle'],['cardTitle','Card Title'],['academicSession','Academic Session'],['validUntil','Valid Until'],['helplinePhone','Helpline'],['principalName','Principal Name'],['principalTitle','Principal Title'],['schoolAddress','School Address']
              ] as Array<[keyof IdCardTemplate,string]>).map(([field,label]) => <label key={field} className="text-xs font-bold">{label}<input value={String(template[field] ?? '')} onChange={(event) => updateTemplate({ [field]: event.target.value } as Partial<IdCardTemplate>)} className="clay-input mt-1 h-11 w-full px-3 text-sm" /></label>)}
            </div>
            <label className="block text-xs font-bold">Back Instructions (one per line)<textarea value={template.backInstructions.join('\n')} onChange={(event) => updateTemplate({ backInstructions: event.target.value.split('\n').filter(Boolean).slice(0,6) })} className="clay-input mt-1 min-h-28 w-full p-3" /></label>
            <div className="grid gap-2 sm:grid-cols-2">{Object.entries(template.fieldConfig).map(([field,value]) => <label key={field} className="flex items-center gap-2 text-xs font-bold"><input type="checkbox" checked={value} onChange={(event) => updateTemplate({ fieldConfig: { ...template.fieldConfig, [field]: event.target.checked } })} />{field.replace(/^show/, 'Show ')}</label>)}</div>
            <div className="sticky bottom-2 flex flex-wrap gap-2 rounded-xl bg-white/95 p-2">
              <button type="button" disabled={busy} onClick={save} className="clay-btn clay-btn-indigo inline-flex items-center gap-2 px-4 py-2 text-xs font-bold"><Save className="h-4 w-4" />Save &amp; Publish</button>
              <button type="button" disabled={busy} onClick={reset} className="clay-btn clay-btn-soft inline-flex items-center gap-2 px-4 py-2 text-xs font-bold"><RotateCcw className="h-4 w-4" />Restore Official Template</button>
            </div>
          </div>
          <div className="clay-card p-5 sm:p-6 xl:col-span-5 xl:sticky xl:top-20">
            <select value={selectedCardId ?? ''} onChange={(event) => setSelectedCardId(event.target.value ? Number(event.target.value) : null)} className="clay-input mb-3 w-full px-3"><option value="">Use first cardholder / preview profile</option>{cards.map((card) => <option key={card.id} value={card.id}>{card.fullName} — {card.idCode}</option>)}</select>
            <div className="flex justify-center"><DigitalIdCardShowcase template={template} card={previewCard} /></div>
          </div>
        </div>
      )}
    </div>
  );
}
