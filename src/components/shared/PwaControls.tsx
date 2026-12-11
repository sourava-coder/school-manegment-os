import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  GraduationCap,
  Lock,
  Share,
  ShieldCheck,
  Smartphone,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import type { PortalRole } from '../../types/school';
import { buildSingleAppAndroidConfig } from '../../lib/seoAndApk';
import { useOnlineStatus, usePWAInstall } from '../../lib/usePWAInstall';

export type DownloadAppTarget = PortalRole;

export const DOWNLOAD_APP_CATALOG: Record<
  DownloadAppTarget,
  {
    name: string;
    shortName: string;
    route: string;
    themeColor: string;
    description: string;
    iconSrc: string;
    cardClay: string;
    btnClay: string;
    iconBg: string;
  }
> = {
  admin: {
    name: 'School Admin App',
    shortName: 'Admin App',
    route: '/admin',
    themeColor: '#4f46e5',
    description: 'Manage classes, students, faculty, INR UPI fees, examinations, and profile approvals.',
    iconSrc: '/pwa-admin-192x192.png',
    cardClay: 'clay-indigo',
    btnClay: 'clay-btn-indigo',
    iconBg: 'bg-gradient-to-br from-indigo-500 to-blue-600 text-white',
  },
  faculty: {
    name: 'School Faculty App',
    shortName: 'Faculty App',
    route: '/faculty',
    themeColor: '#0d9488',
    description: 'Mark section attendance, verify parent UPI screenshots & UTR receipts, enter marks, and share homework.',
    iconSrc: '/pwa-faculty-192x192.png',
    cardClay: 'clay-emerald',
    btnClay: 'clay-btn-teal',
    iconBg: 'bg-gradient-to-br from-teal-500 to-emerald-600 text-white',
  },
  parent: {
    name: 'School Parents App',
    shortName: 'Parents App',
    route: '/parent',
    themeColor: '#ea580c',
    description: 'Track single-student attendance, pay school fees in 1-click via UPI, and view verified receipts & results.',
    iconSrc: '/pwa-parent-192x192.png',
    cardClay: 'clay-amber',
    btnClay: 'clay-btn-amber',
    iconBg: 'bg-gradient-to-br from-orange-500 to-amber-500 text-white',
  },
};

function getTargetIcon(target: DownloadAppTarget) {
  if (target === 'faculty') return GraduationCap;
  if (target === 'parent') return Users;
  return ShieldCheck;
}

export function AppDownloadModal({
  target,
  onClose,
}: {
  target: DownloadAppTarget | null;
  onClose: () => void;
}) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [copied, setCopied] = useState(false);
  const [kitDownloaded, setKitDownloaded] = useState(false);
  const [installMessage, setInstallMessage] = useState<string | null>(null);

  if (!target) return null;

  const info = DOWNLOAD_APP_CATALOG[target];
  const Icon = getTargetIcon(target);
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const currentPathname = typeof window !== 'undefined' ? window.location.pathname : '/';
  const isOnTargetRoute = currentPathname.toLowerCase().startsWith(info.route);
  const androidCfg = buildSingleAppAndroidConfig(target, origin);

  async function handleNativeInstall() {
    setInstallMessage(null);
    if (!isOnTargetRoute) {
      window.location.assign(`${info.route}?install=1`);
      return;
    }
    const outcome = await install();
    if (outcome === 'accepted') {
      setInstallMessage(`${info.name} installed on your device as an isolated standalone app.`);
    } else if (outcome === 'dismissed') {
      setInstallMessage('Install dialog was closed. You can install anytime from this menu.');
    } else {
      setInstallMessage(
        `In Chrome Android, tap the top-right menu (⋮) → "Install app" to install ONLY ${info.name} as a native Android WebAPK.`,
      );
    }
  }

  function handleDownloadApkKit() {
    const anchor = document.createElement('a');
    anchor.href = `/api/download/android-apk-kit/${target}`;
    anchor.download = `schoolos-${target}-android-apk-kit.json`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    setKitDownloaded(true);
    window.setTimeout(() => setKitDownloaded(false), 3000);
  }

  async function handleCopyUrl() {
    try {
      await navigator.clipboard.writeText(androidCfg.appUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div
      className="clay-modal-backdrop fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="download-modal-title"
      onClick={onClose}
    >
      <div
        className="clay-modal-panel w-full max-w-lg clay-card p-6 sm:p-7 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <img
              src={info.iconSrc}
              alt={info.name}
              className="w-12 h-12 rounded-2xl object-cover ring-2 ring-white/90 dark:ring-slate-700 shadow-sm shrink-0"
            />
            <div>
              <h2
                id="download-modal-title"
                className="text-lg font-extrabold font-display text-slate-900 dark:text-white"
              >
                Download {info.name}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Single-App Android Install &amp; Standalone APK Builder
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close download modal"
            className="clay-btn clay-btn-soft min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-600 dark:text-slate-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className={`mt-4 ${info.cardClay} p-3.5 flex items-start gap-2.5 text-xs text-slate-800 dark:text-slate-100`}>
          <Lock className="w-4 h-4 shrink-0 mt-0.5 text-indigo-700 dark:text-indigo-300" />
          <div>
            <p className="font-bold">Strict Single-App Isolation ({info.route})</p>
            <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              This package installs <strong>ONLY {info.name}</strong> (Android ID:{' '}
              <code className="font-mono font-semibold">{androidCfg.packageId}</code>). Other school apps are completely excluded.
            </p>
          </div>
        </div>

        {installMessage && (
          <div className="mt-4 clay-emerald p-3 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
            {installMessage}
          </div>
        )}

        <div className="mt-5 space-y-2.5">
          {!isInstalled && (
            <button
              type="button"
              onClick={handleNativeInstall}
              className={`w-full min-h-[46px] px-4 text-xs font-bold inline-flex items-center justify-center gap-2 clay-btn ${info.btnClay}`}
            >
              <Smartphone className="w-4 h-4" />
              <span>
                {!isOnTargetRoute
                  ? `Open Isolated ${info.shortName} Installer`
                  : isInstallable
                    ? `Install ${info.shortName} on Android / Phone (1-Click)`
                    : `Install ${info.shortName} Only (Android WebAPK)`}
              </span>
            </button>
          )}

          <a
            href={androidCfg.pwaBuilderUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[44px] px-4 text-xs font-bold inline-flex items-center justify-center gap-2 clay-btn clay-btn-soft text-slate-800 dark:text-slate-100"
          >
            <ExternalLink className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span>Build Signed Android .APK ({info.shortName} Only)</span>
          </a>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleDownloadApkKit}
              className="clay-btn clay-btn-soft min-h-[42px] px-3.5 text-xs text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-2"
            >
              {kitDownloaded ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <FileCode2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              )}
              <span>{kitDownloaded ? 'APK Kit Saved' : 'Download APK Build Kit'}</span>
            </button>

            <button
              type="button"
              onClick={handleCopyUrl}
              className="clay-btn clay-btn-soft min-h-[42px] px-3.5 text-xs text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-2"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'App Link Copied!' : `Copy ${info.shortName} Link`}</span>
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="clay-well p-3.5">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
              <Smartphone className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>{isIOS ? 'iPhone & iPad (Safari)' : 'Android Phone (Direct Install)'}</span>
            </div>
            {isIOS ? (
              <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                Open <strong>{info.route}</strong> in Safari, tap <Share className="inline w-3 h-3 mx-0.5" />{' '}
                <strong>Share</strong> → <strong>Add to Home Screen</strong> to install only {info.shortName}.
              </p>
            ) : (
              <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                On Android Chrome, tap <strong>Install</strong> above or menu <strong>⋮ → Install app</strong> to
                install a standalone Android WebAPK for <strong>{info.shortName}</strong> only.
              </p>
            )}
          </div>

          <div className="clay-well p-3.5">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
              <Icon className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              <span>Distributable Android .APK</span>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              Need a signed <strong>.apk</strong> file to share directly? Use <strong>Build Signed Android .APK</strong>{' '}
              (PWABuilder) or the downloaded TWA kit — pre-locked strictly to <strong>{info.route}</strong>.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PWAInstallButton({
  target,
  label = 'Download App',
  compact = false,
}: {
  target: DownloadAppTarget;
  label?: string;
  compact?: boolean;
}) {
  const { isInstalled } = usePWAInstall();
  const [modalOpen, setModalOpen] = useState(false);

  if (isInstalled) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setModalOpen(true)}
        className={`clay-btn clay-btn-indigo ${
          compact ? 'min-h-[36px] px-3 text-xs' : 'min-h-[40px] px-3.5 text-xs'
        } inline-flex items-center gap-1.5`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className={compact ? 'hidden sm:inline' : ''}>{label}</span>
      </button>

      <AppDownloadModal
        target={modalOpen ? target : null}
        onClose={() => setModalOpen(false)}
      />
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 clay-amber px-4 py-2.5 flex items-center gap-2.5 text-xs font-bold text-amber-950 dark:text-amber-100 shadow-lg"
    >
      <WifiOff className="w-4 h-4 shrink-0 text-amber-700 dark:text-amber-300" />
      <span>You are offline. Cached screens remain available; live changes will resume once connected.</span>
    </div>
  );
}
