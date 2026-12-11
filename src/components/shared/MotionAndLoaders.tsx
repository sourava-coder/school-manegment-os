import React, { useEffect } from 'react';

export function InlineSpinner({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block rounded-full border-2 border-current border-t-transparent animate-spin ${className}`}
    />
  );
}

export function AppSplashLoader({
  label = 'Loading application...',
  accent = 'indigo',
}: {
  label?: string;
  accent?: 'indigo' | 'teal' | 'amber';
}) {
  const ringColor =
    accent === 'teal'
      ? 'border-teal-500 border-t-emerald-300'
      : accent === 'amber'
        ? 'border-orange-500 border-t-amber-300'
        : 'border-indigo-500 border-t-violet-300';

  const glowBg =
    accent === 'teal'
      ? 'from-teal-500/20 to-emerald-500/10'
      : accent === 'amber'
        ? 'from-orange-500/20 to-amber-500/10'
        : 'from-indigo-500/20 to-violet-500/10';

  const dotColor =
    accent === 'teal' ? 'bg-teal-500' : accent === 'amber' ? 'bg-orange-500' : 'bg-indigo-500';

  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-screen clay-canvas flex flex-col items-center justify-center px-6"
    >
      <div className="clay-card clay-modal-panel px-10 py-9 flex flex-col items-center gap-5 max-w-xs w-full text-center">
        <div className={`relative w-20 h-20 rounded-3xl bg-gradient-to-br ${glowBg} flex items-center justify-center`}>
          <div className={`absolute inset-1 rounded-full border-[3px] ${ringColor} animate-spin`} />
          <img
            src="/icon.svg"
            alt="School OS"
            referrerPolicy="no-referrer"
            className="w-12 h-12 rounded-2xl object-cover ring-2 ring-white dark:ring-slate-700 shadow-md"
          />
        </div>
        <div className="space-y-1.5">
          <p className="text-sm font-extrabold font-display text-slate-900 dark:text-white">{label}</p>
          <div className="flex items-center justify-center gap-1.5 pt-0.5">
            <span className={`w-1.5 h-1.5 rounded-full animate-pulse ${dotColor}`} />
            <span className={`w-1.5 h-1.5 rounded-full animate-pulse [animation-delay:150ms] ${dotColor}`} />
            <span className={`w-1.5 h-1.5 rounded-full animate-pulse [animation-delay:300ms] ${dotColor}`} />
          </div>
        </div>
      </div>
    </div>
  );
}

export function ActionLoadingOverlay({
  visible,
  label = 'Processing...',
}: {
  visible: boolean;
  label?: string;
}) {
  if (!visible) return null;
  return (
    <div
      role="status"
      aria-live="assertive"
      className="clay-modal-backdrop fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/40 p-4"
    >
      <div className="clay-card clay-modal-panel px-7 py-5 flex items-center gap-3.5">
        <InlineSpinner className="w-5 h-5 text-indigo-600 dark:text-indigo-300" />
        <span className="text-sm font-bold text-slate-900 dark:text-white">{label}</span>
      </div>
    </div>
  );
}

export function TabTransition({
  tabKey,
  children,
}: {
  tabKey: string;
  children: React.ReactNode;
}) {
  return (
    <div key={tabKey} className="clay-tab-enter">
      {children}
    </div>
  );
}

export function AnimatedModal({
  open,
  onClose,
  ariaLabel,
  maxWidth = 'max-w-md',
  children,
}: {
  open: boolean;
  onClose: () => void;
  ariaLabel: string;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="clay-modal-backdrop fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/55"
    >
      <div className={`clay-modal-panel w-full ${maxWidth} clay-card p-6 max-h-[90vh] overflow-y-auto`}>
        {children}
      </div>
    </div>
  );
}
