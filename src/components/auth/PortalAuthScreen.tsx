import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Download,
  GraduationCap,
  Lock,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
  Users,
} from 'lucide-react';
import { apiFetch, setAuthTokens } from '../../lib/api';
import { usePWAInstall } from '../../lib/usePWAInstall';
import type { AuthUser, PortalRole, SchoolConfig } from '../../types/school';
import { InlineSpinner } from '../shared/MotionAndLoaders';
import { AppDownloadModal, PWAInstallButton } from '../shared/PwaControls';

interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
  school: SchoolConfig;
}

const APP_META: Record<
  PortalRole,
  {
    name: string;
    shortName: string;
    shortDesc: string;
    route: string;
    androidPackageId: string;
    identifierLabel: string;
    identifierPlaceholder: string;
    cardClay: string;
    btnClay: string;
    iconBg: string;
    accessNote: string;
  }
> = {
  admin: {
    name: 'School OS Admin',
    shortName: 'Admin App',
    shortDesc: 'Manage classes, students, faculty, INR UPI fees, exams, profile approvals, and settings.',
    route: '/admin',
    androidPackageId: 'com.schoolos.admin',
    identifierLabel: 'Admin ID or Email',
    identifierPlaceholder: 'Enter admin email',
    cardClay: 'clay-indigo',
    btnClay: 'clay-btn-indigo',
    iconBg: 'bg-gradient-to-br from-indigo-500 to-blue-600 text-white',
    accessNote: 'Sign in using the administrator credentials for this installation.',
  },
  faculty: {
    name: 'School OS Faculty',
    shortName: 'Faculty App',
    shortDesc: 'Mark daily section attendance, verify parent UPI screenshots & UTR receipts, enter marks, and homework.',
    route: '/faculty',
    androidPackageId: 'com.schoolos.faculty',
    identifierLabel: 'Faculty ID or Email',
    identifierPlaceholder: 'Enter faculty ID or email',
    cardClay: 'clay-emerald',
    btnClay: 'clay-btn-teal',
    iconBg: 'bg-gradient-to-br from-teal-500 to-emerald-600 text-white',
    accessNote: 'Sign in using the Faculty ID and password created by your School Admin.',
  },
  parent: {
    name: 'School OS Parent',
    shortName: 'Parents App',
    shortDesc: 'Track single-student attendance, pay fees in ₹ via UPI with screenshot proof, view receipts and results.',
    route: '/parent',
    androidPackageId: 'com.schoolos.parent',
    identifierLabel: 'Student ID or Registered Mobile',
    identifierPlaceholder: 'Enter student ID or registered mobile',
    cardClay: 'clay-amber',
    btnClay: 'clay-btn-amber',
    iconBg: 'bg-gradient-to-br from-orange-500 to-amber-500 text-white',
    accessNote: 'Sign in with your Student ID or registered mobile and administrator-issued password.',
  },
};

/**
 * Clean First-Page Application Directory at `/` with strictly isolated per-app Open & Android Download options.
 * No bundled "all apps" download exists — downloading any app installs ONLY that single application.
 */
export function AppDirectoryScreen({
  darkMode,
  onToggleDark,
  onSelectApp,
}: {
  darkMode: boolean;
  onToggleDark: () => void;
  onSelectApp: (portal: PortalRole) => void;
}) {
  const apps: Array<{ role: PortalRole; icon: React.ComponentType<{ className?: string }> }> = [
    { role: 'admin', icon: ShieldCheck },
    { role: 'faculty', icon: GraduationCap },
    { role: 'parent', icon: Users },
  ];

  function handleDownloadSingleApp(role: PortalRole) {
    // Full navigation ensures the browser loads ONLY that single app's isolated webmanifest from byte 1
    window.location.assign(`${APP_META[role].route}?install=1`);
  }

  return (
    <div className="min-h-screen clay-canvas text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="w-full clay-header sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-5 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/icon.svg"
              alt="School OS"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-2xl object-cover ring-2 ring-white/90 dark:ring-slate-700 shadow-sm shrink-0"
            />
            <div className="min-w-0">
              <span className="block text-base font-extrabold tracking-tight font-display text-slate-900 dark:text-white truncate">
                School OS
              </span>
              <span className="hidden sm:block text-[11px] font-semibold text-indigo-600 dark:text-indigo-300 leading-none">
                School management platform
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onToggleDark}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              className="clay-btn clay-btn-soft min-h-[38px] min-w-[38px] px-3 text-xs text-slate-700 dark:text-slate-200 inline-flex items-center gap-2"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-600" />}
              <span className="hidden sm:inline">{darkMode ? 'Light' : 'Dark'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-5 sm:px-6 py-10 sm:py-14 flex flex-col justify-center">
        <div className="clay-tab-enter text-center max-w-2xl mx-auto">
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight font-display text-slate-900 dark:text-white">
            Choose a portal
          </h1>
          <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Admin, Faculty, and Parents are three completely separate standalone apps. Download or open only the single app you need.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-6">
          {apps.map(({ role, icon: Icon }) => {
            const meta = APP_META[role];
            return (
              <article
                key={role}
                className={`clay-tab-enter ${meta.cardClay} p-6 flex flex-col justify-between transition-transform duration-150 hover:-translate-y-1`}
              >
                <div>
                  <div className={`w-12 h-12 clay-icon-well flex items-center justify-center ${meta.iconBg}`}>
                    <Icon className="w-6 h-6" />
                  </div>
                  <h2 className="mt-5 text-lg font-extrabold font-display text-slate-900 dark:text-white">
                    {meta.name}
                  </h2>
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {meta.shortDesc}
                  </p>
                </div>

                <div className="mt-6 space-y-2.5">
                  <button
                    type="button"
                    onClick={() => onSelectApp(role)}
                    className={`w-full min-h-[44px] px-4 text-xs inline-flex items-center justify-center gap-2 clay-btn ${meta.btnClay}`}
                  >
                    <span>Open {meta.shortName}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownloadSingleApp(role)}
                    className="w-full min-h-[42px] px-4 text-xs inline-flex items-center justify-center gap-2 clay-btn clay-btn-soft text-slate-800 dark:text-slate-100"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download {meta.shortName} (APK)</span>
                  </button>

                  <p className="text-center text-[11px] font-mono text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1">
                    <Smartphone className="w-3 h-3 shrink-0" />
                    <span>{meta.route} · Single App Only</span>
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      </main>
    </div>
  );
}

/**
 * Clean Standalone Sign-In Screen for a single app (/admin, /faculty, or /parent).
 * Zero self-signup, zero Google auto-creation, zero demo bypasses.
 */
export function StandalonePortalLogin({
  portal,
  darkMode,
  onToggleDark,
  onBackToDirectory,
  onAuthenticated,
}: {
  portal: PortalRole;
  darkMode: boolean;
  onToggleDark: () => void;
  onBackToDirectory: () => void;
  onAuthenticated: (user: AuthUser, school: SchoolConfig) => void;
}) {
  const { isInstalled } = usePWAInstall();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [setupName, setSetupName] = useState('Administrator');
  const [adminStatus, setAdminStatus] = useState<{
    checked: boolean;
    envConfigured: boolean;
    setupRequired: boolean;
  }>({
    checked: portal !== 'admin',
    envConfigured: false,
    setupRequired: false,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autoInstallOpen, setAutoInstallOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return params.get('install') === '1';
  });

  const meta = APP_META[portal];
  const Icon = portal === 'admin' ? ShieldCheck : portal === 'faculty' ? GraduationCap : Users;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('install') === '1') {
      setAutoInstallOpen(true);
      params.delete('install');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, [portal]);

  useEffect(() => {
    if (portal !== 'admin') {
      setAdminStatus({ checked: true, envConfigured: false, setupRequired: false });
      return;
    }
    let cancelled = false;
    apiFetch<{ envConfigured: boolean; setupRequired: boolean }>('/api/auth/admin-status', {
      skipAuth: true,
    })
      .then((res) => {
        if (!cancelled) {
          setAdminStatus({
            checked: true,
            envConfigured: res.envConfigured,
            setupRequired: res.setupRequired,
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAdminStatus({ checked: true, envConfigured: false, setupRequired: false });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [portal]);

  async function handleCredentialLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiFetch<LoginResponse>('/api/auth/login', {
        method: 'POST',
        skipAuth: true,
        body: { portal, identifier, password },
      });
      setAuthTokens(res.accessToken, res.refreshToken);
      onAuthenticated(res.user, res.school);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleInitialAdminSetup(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiFetch<LoginResponse>('/api/auth/admin-setup', {
        method: 'POST',
        skipAuth: true,
        body: {
          identifier,
          fullName: setupName,
          password,
        },
      });
      setAuthTokens(res.accessToken, res.refreshToken);
      onAuthenticated(res.user, res.school);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Initial admin setup failed.');
    } finally {
      setBusy(false);
    }
  }

  const showAdminSetup = portal === 'admin' && adminStatus.checked && adminStatus.setupRequired;

  return (
    <div className="min-h-screen clay-canvas text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="w-full clay-header sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          {isInstalled ? (
            <div className="flex items-center gap-2.5 min-w-0">
              <div className={`w-8 h-8 clay-icon-well flex items-center justify-center shrink-0 ${meta.iconBg}`}>
                <Icon className="w-4 h-4" />
              </div>
              <span className="text-xs font-extrabold font-display text-slate-900 dark:text-white truncate">
                {meta.name}
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={onBackToDirectory}
              className="clay-btn clay-btn-soft min-h-[38px] px-3.5 text-xs text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>All Apps</span>
            </button>
          )}

          <div className="flex items-center gap-2.5">
            <PWAInstallButton target={portal} label={`Download ${meta.shortName} (APK)`} compact />
            <button
              type="button"
              onClick={onToggleDark}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              className="clay-btn clay-btn-soft min-h-[38px] min-w-[38px] flex items-center justify-center text-slate-700 dark:text-slate-200"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-600" />}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-5 py-10">
        <section className="clay-modal-panel w-full max-w-md clay-card p-7 sm:p-8">
          <div className="flex items-center gap-3.5">
            <div className={`w-12 h-12 clay-icon-well flex items-center justify-center shrink-0 ${meta.iconBg}`}>
              <Icon className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold font-display text-slate-900 dark:text-white">
                {meta.name}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {showAdminSetup ? 'One-Time Admin Setup' : 'Authorized Personnel Only'}
              </p>
            </div>
          </div>

          {error && (
            <div role="alert" className="mt-5 clay-rose p-3.5 text-xs font-semibold text-rose-800 dark:text-rose-200">
              {error}
            </div>
          )}

          {!adminStatus.checked ? (
            <div className="mt-8 py-6 flex items-center justify-center gap-2.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
              <InlineSpinner className="w-4 h-4" />
              <span>Checking admin configuration...</span>
            </div>
          ) : showAdminSetup ? (
            <form onSubmit={handleInitialAdminSetup} className="mt-6 space-y-4">
              <div className="clay-indigo p-3.5 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                Administrator credentials are not configured yet. Create your Admin ID and password below, or configure them in the server environment.
              </div>

              <div>
                <label htmlFor="setup-name" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Admin Name
                </label>
                <input
                  id="setup-name"
                  type="text"
                  required
                  value={setupName}
                  onChange={(e) => setSetupName(e.target.value)}
                  placeholder="Administrator"
                  className="clay-input w-full min-h-[44px] px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label htmlFor="setup-id" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Admin ID or Email
                </label>
                <input
                  id="setup-id"
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Enter admin email"
                  className="clay-input w-full min-h-[44px] px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label htmlFor="setup-pw" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Admin Password (min 6 characters)
                </label>
                <input
                  id="setup-pw"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create a strong admin password"
                  className="clay-input w-full min-h-[44px] px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className={`w-full min-h-[46px] text-sm inline-flex items-center justify-center gap-2 clay-btn ${meta.btnClay} disabled:opacity-60`}
              >
                {busy && <InlineSpinner />}
                <span>{busy ? 'Activating Admin...' : 'Save Admin Login & Enter'}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleCredentialLogin} className="mt-6 space-y-4">
              <div>
                <label htmlFor="auth-identifier" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  {meta.identifierLabel}
                </label>
                <input
                  id="auth-identifier"
                  type="text"
                  required
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={meta.identifierPlaceholder}
                  className="clay-input w-full min-h-[44px] px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label htmlFor="auth-password" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your issued password"
                  className="clay-input w-full min-h-[44px] px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className={`w-full min-h-[46px] text-sm inline-flex items-center justify-center gap-2 clay-btn ${meta.btnClay} disabled:opacity-60`}
              >
                {busy && <InlineSpinner />}
                <span>{busy ? 'Signing in...' : 'Sign In'}</span>
              </button>

              <div className="pt-2 flex items-start gap-2 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                <Lock className="w-3.5 h-3.5 mt-0.5 shrink-0 text-slate-400" />
                <span>
                  {portal === 'admin' && adminStatus.envConfigured
                    ? 'Administrator credentials are configured for this installation.'
                    : meta.accessNote}
                </span>
              </div>
            </form>
          )}
        </section>
      </main>

      <AppDownloadModal
        target={autoInstallOpen ? portal : null}
        onClose={() => setAutoInstallOpen(false)}
      />
    </div>
  );
}
