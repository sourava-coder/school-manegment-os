import { useRef, useState } from 'react';
import { Camera, LoaderCircle, Move, Trash2, Upload, X } from 'lucide-react';
import { positionStudentPhoto } from '../../lib/studentPhoto';

export function StudentPhotoUploader({
  photoUrl,
  fullName,
  onChange,
  compact = false,
  accent = 'indigo',
}: {
  photoUrl: string | null;
  fullName: string;
  onChange: (value: string | null) => void | Promise<void>;
  compact?: boolean;
  accent?: 'indigo' | 'amber';
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const [source, setSource] = useState<string | null>(null);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [sourceDimensions, setSourceDimensions] = useState<{ width: number; height: number } | null>(null);
  const dragStart = useRef<{ x: number; y: number; offsetX: number; offsetY: number } | null>(null);
  const initials = fullName.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase();

  async function handleFile(file?: File) {
    if (!file) return;
    setError(null);
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Please select a PNG, JPG, or WebP image.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError('Photo is too large. Maximum size is 8 MB.');
      return;
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Could not read the selected photo.'));
      reader.readAsDataURL(file);
    }).catch((err: unknown) => {
      setError(err instanceof Error ? err.message : 'Could not read the photo.');
      return null;
    });
    if (!dataUrl) return;
    setSource(dataUrl);
    setSourceDimensions(null);
    setOffsetX(0);
    setOffsetY(0);
    setCropOpen(true);
    if (inputRef.current) inputRef.current.value = '';
  }

  async function applyCrop() {
    if (!source) return;
    setBusy(true);
    setError(null);
    try {
      const photo = await positionStudentPhoto(source, offsetX, offsetY);
      await onChange(photo);
      setCropOpen(false);
      setSource(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not crop the photo.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={compact ? 'flex items-center gap-3' : 'rounded-2xl border border-slate-200 bg-white p-4'}>
      <div className="relative h-24 w-24 shrink-0">
        <div className={`h-24 w-24 overflow-hidden rounded-full border-4 border-white shadow-md ring-2 ${accent === 'amber' ? 'bg-amber-100 ring-orange-500' : 'bg-indigo-100 ring-indigo-500'}`}>
          {photoUrl ? (
            <img src={photoUrl} alt={`${fullName} photo`} className="h-full w-full object-cover" />
          ) : (
            <div className={`flex h-full w-full items-center justify-center text-2xl font-black ${accent === 'amber' ? 'text-orange-700' : 'text-indigo-700'}`}>{initials || 'S'}</div>
          )}
        </div>
        <button type="button" onClick={() => inputRef.current?.click()} className={`absolute bottom-0 right-0 flex h-9 w-9 items-center justify-center rounded-full text-white shadow-lg ${accent === 'amber' ? 'bg-orange-600' : 'bg-indigo-600'}`} aria-label="Upload photo">
          {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
        </button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => inputRef.current?.click()} className={`clay-btn inline-flex min-h-[38px] items-center gap-2 px-3 text-xs font-bold disabled:opacity-60 ${accent === 'amber' ? 'clay-btn-amber' : 'clay-btn-indigo'}`}>
          <Upload className="h-4 w-4" /> {photoUrl ? 'Change Photo' : 'Upload / Change Photo'}
        </button>
        {photoUrl && (
          <button type="button" disabled={busy} onClick={async () => { setBusy(true); setError(null); try { await onChange(null); } catch (err) { setError(err instanceof Error ? err.message : 'Could not remove photo.'); } finally { setBusy(false); } }} className="clay-btn clay-btn-soft inline-flex min-h-[38px] items-center gap-2 px-3 text-xs font-bold text-rose-700 disabled:opacity-60">
            <Trash2 className="h-4 w-4" /> Remove
          </button>
        )}
      </div>
      <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(event) => void handleFile(event.target.files?.[0])} />
      {error && <p role="alert" className="mt-2 text-xs font-semibold text-rose-700">{error}</p>}

      {cropOpen && source && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Position profile photo">
          <div className="clay-card w-full max-w-md p-5">
            <div className="flex items-center justify-between"><h3 className="text-sm font-extrabold">Position Profile Photo</h3><button type="button" onClick={() => setCropOpen(false)} className="clay-btn clay-btn-soft flex h-9 w-9 items-center justify-center"><X className="h-4 w-4" /></button></div>
            <p className="mt-1 text-xs text-slate-600">Drag the photo to adjust it inside the round frame. The complete photo is shown first.</p>
            <div
              className="relative mx-auto mt-4 flex h-64 w-64 touch-none cursor-grab items-center justify-center overflow-hidden rounded-full border-4 border-white bg-slate-100 shadow-lg ring-2 ring-indigo-500 active:cursor-grabbing"
              onPointerDown={(event) => {
                dragStart.current = { x: event.clientX, y: event.clientY, offsetX, offsetY };
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={(event) => {
                if (!dragStart.current) return;
                const nextX = dragStart.current.offsetX + event.clientX - dragStart.current.x;
                const nextY = dragStart.current.offsetY + event.clientY - dragStart.current.y;
                const fitScale = sourceDimensions ? Math.min(256 / sourceDimensions.width, 256 / sourceDimensions.height) : 1;
                const imageWidth = sourceDimensions ? sourceDimensions.width * fitScale : 256;
                const imageHeight = sourceDimensions ? sourceDimensions.height * fitScale : 256;
                setOffsetX(Math.max(-(256 - imageWidth) / 2, Math.min((256 - imageWidth) / 2, nextX)));
                setOffsetY(Math.max(-(256 - imageHeight) / 2, Math.min((256 - imageHeight) / 2, nextY)));
              }}
              onPointerUp={() => { dragStart.current = null; }}
              onPointerCancel={() => { dragStart.current = null; }}
            >
              <img
                src={source}
                alt="Photo positioning preview"
                draggable={false}
                className="pointer-events-none absolute max-h-64 max-w-64 select-none object-contain"
                style={{ left: '50%', top: '50%', transform: `translate(calc(-50% + ${offsetX}px), calc(-50% + ${offsetY}px))` }}
                onLoad={(event) => setSourceDimensions({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
              />
            </div>
            <div className="mt-3 flex justify-center"><button type="button" onClick={() => { setOffsetX(0); setOffsetY(0); }} className="clay-btn clay-btn-soft inline-flex items-center gap-2 px-3 py-2 text-xs"><Move className="h-3.5 w-3.5" />Center photo</button></div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setCropOpen(false)} className="clay-btn clay-btn-soft px-4 py-2 text-xs">Cancel</button>
              <button type="button" disabled={busy} onClick={() => void applyCrop()} className="clay-btn clay-btn-indigo inline-flex items-center gap-2 px-4 py-2 text-xs disabled:opacity-60">{busy && <LoaderCircle className="h-4 w-4 animate-spin" />}Use Photo</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
