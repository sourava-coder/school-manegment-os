import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch, clearAuthTokens, getRefreshToken, restoreAuthSession } from './lib/api';
import { parsePortalRoute } from './lib/schoolLogic';
import { getPortalSeoMeta } from './lib/seoAndApk';
import type { AuthUser, PortalRole, SchoolConfig } from './types/school';
import { AppDirectoryScreen, StandalonePortalLogin } from './components/auth/PortalAuthScreen';
import { AdminApp } from './components/admin/AdminApp';
import { FacultyApp } from './components/faculty/FacultyApp';
import { ParentApp } from './components/parent/ParentApp';
import { AppSplashLoader } from './components/shared/MotionAndLoaders';
import { OfflineIndicator } from './components/shared/PwaControls';
import { ConfirmModal } from './components/shared/UiPrimitives';

const PORTAL_PATHS: Record<PortalRole, string> = {
  admin: '/admin',
  faculty: '/faculty',
  parent: '/parent',
};

function upsertMetaTag(attr: 'name' | 'property', key: string, content: string) {
  let el = document.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('schoolos_theme') === 'dark';
    } catch {
      return false;
    }
  });
  const [routePortal, setRoutePortal] = useState<PortalRole | null>(() =>
    parsePortalRoute(window.location.pathname, window.location.search),
  );
  const [booting, setBooting] = useState(() =>
    parsePortalRoute(window.location.pathname, window.location.search) !== null,
  );
  const [user, setUser] = useState<AuthUser | null>(null);
  const [school, setSchool] = useState<SchoolConfig | null>(null);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('schoolos_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  useEffect(() => {
    const seo = getPortalSeoMeta(routePortal, window.location.origin);
    document.title = seo.title;

    upsertMetaTag('name', 'description', seo.description);
    upsertMetaTag('name', 'keywords', seo.keywords);
    upsertMetaTag('name', 'theme-color', seo.themeColor);
    upsertMetaTag('name', 'apple-mobile-web-app-title', seo.appleTitle);
    upsertMetaTag('property', 'og:title', seo.title);
    upsertMetaTag('property', 'og:description', seo.description);
    upsertMetaTag('property', 'og:url', seo.canonicalUrl);
    upsertMetaTag('property', 'og:image', seo.ogImageUrl);
    upsertMetaTag('name', 'twitter:title', seo.title);
    upsertMetaTag('name', 'twitter:description', seo.description);
    upsertMetaTag('name', 'twitter:image', seo.ogImageUrl);

    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', seo.canonicalUrl);

    const existingManifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (seo.manifestHref) {
      if (existingManifest) {
        if (existingManifest.getAttribute('href') !== seo.manifestHref) {
          existingManifest.setAttribute('href', seo.manifestHref);
        }
      } else {
        const link = document.createElement('link');
        link.rel = 'manifest';
        link.href = seo.manifestHref;
        document.head.appendChild(link);
      }
    } else if (existingManifest) {
      existingManifest.remove();
    }
  }, [routePortal]);

  useEffect(() => {
    const onPopState = () => {
      setRoutePortal(parsePortalRoute(window.location.pathname, window.location.search));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateToPortal = useCallback((target: PortalRole | null) => {
    const nextPath = target ? PORTAL_PATHS[target] : '/';
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setRoutePortal(target);
  }, []);

  const bootstrapSession = useCallback(async () => {
    try {
      const session = await restoreAuthSession();
      if (!session) return;
      if (session.user && session.school) {
        setUser(session.user);
        setSchool(session.school);
      } else {
        const res = await apiFetch<{ user: AuthUser; school: SchoolConfig }>('/api/auth/me');
        setUser(res.user);
        setSchool(res.school);
      }
    } catch {
      clearAuthTokens();
      setUser(null);
      setSchool(null);
    } finally {
      setBooting(false);
    }
  }, []);

  useEffect(() => {
    if (routePortal) {
      setBooting(true);
      void bootstrapSession();
    } else {
      setBooting(false);
    }
  }, [bootstrapSession, routePortal]);

  const requestLogout = useCallback(() => {
    setLogoutConfirmOpen(true);
  }, []);

  async function confirmLogout() {
    setLogoutConfirmOpen(false);
    const refreshToken = getRefreshToken();
    try {
      if (refreshToken) {
        await apiFetch('/api/auth/logout', { method: 'POST', body: { refreshToken } });
      }
    } catch {
      // ignore logout network errors
    } finally {
      clearAuthTokens();
      setUser(null);
    }
  }

  const accentForPortal =
    routePortal === 'faculty' ? 'teal' : routePortal === 'parent' ? 'amber' : 'indigo';

  return (
    <>
      {booting ? (
        <AppSplashLoader
          accent={accentForPortal}
          label={
            routePortal === 'admin'
              ? 'Loading Admin App...'
              : routePortal === 'faculty'
                ? 'Loading Faculty App...'
                : routePortal === 'parent'
                  ? 'Loading Parents App...'
                  : 'Loading School OS...'
          }
        />
      ) : !routePortal ? (
        <AppDirectoryScreen
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((d) => !d)}
          onSelectApp={(portal) => navigateToPortal(portal)}
        />
      ) : !user || user.role !== routePortal ? (
        <StandalonePortalLogin
          portal={routePortal}
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((d) => !d)}
          onBackToDirectory={() => navigateToPortal(null)}
          onAuthenticated={(u, s) => {
            setUser(u);
            setSchool(s);
          }}
        />
      ) : routePortal === 'admin' ? (
        <AdminApp
          user={user}
          school={school}
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((d) => !d)}
          onLogout={requestLogout}
        />
      ) : routePortal === 'faculty' ? (
        <FacultyApp
          user={user}
          school={school}
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((d) => !d)}
          onLogout={requestLogout}
        />
      ) : (
        <ParentApp
          user={user}
          school={school}
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((d) => !d)}
          onLogout={requestLogout}
        />
      )}

      <OfflineIndicator />

      <ConfirmModal
        open={logoutConfirmOpen}
        title="Sign Out?"
        description="Are you sure you want to sign out of this application? You will need your ID and password to sign back in."
        confirmLabel="Yes, Sign Out"
        destructive
        onConfirm={confirmLogout}
        onCancel={() => setLogoutConfirmOpen(false)}
      />
    </>
  );
}

