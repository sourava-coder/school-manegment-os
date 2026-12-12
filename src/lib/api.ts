import type { AuthUser, SchoolConfig } from '../types/school';

const REFRESH_TOKEN_STORAGE_KEY = 'schoolos_refresh_token';

let inMemoryAccessToken: string | null = null;
let inMemoryRefreshToken: string | null = null;

export interface RestoredAuthSession {
  accessToken: string;
  refreshToken: string;
  user?: AuthUser;
  school?: SchoolConfig;
}

function getStoredRefreshToken(): string | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage.getItem(REFRESH_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function storeRefreshToken(refreshToken: string | null): void {
  try {
    if (typeof window === 'undefined') return;
    if (refreshToken) {
      window.sessionStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, refreshToken);
    } else {
      window.sessionStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Continue with the in-memory session if browser storage is unavailable.
  }
}

export function setAuthTokens(accessToken: string | null, refreshToken: string | null): void {
  inMemoryAccessToken = accessToken;
  inMemoryRefreshToken = refreshToken;
  storeRefreshToken(refreshToken);
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function getRefreshToken(): string | null {
  return inMemoryRefreshToken || getStoredRefreshToken();
}

export function clearAuthTokens(): void {
  inMemoryAccessToken = null;
  inMemoryRefreshToken = null;
  storeRefreshToken(null);
}

async function requestRefreshedSession(): Promise<RestoredAuthSession | null> {
  if (!inMemoryRefreshToken) {
    inMemoryRefreshToken = getStoredRefreshToken();
  }
  if (!inMemoryRefreshToken) return null;
  try {
    const res = await fetch('/api/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: inMemoryRefreshToken }),
    });
    if (res.status === 400 || res.status === 401) {
      clearAuthTokens();
      return null;
    }
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<RestoredAuthSession>;
    if (!data.accessToken || !data.refreshToken) return null;
    setAuthTokens(data.accessToken, data.refreshToken);
    return {
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
      ...(data.user ? { user: data.user } : {}),
      ...(data.school ? { school: data.school } : {}),
    };
  } catch {
    return null;
  }
}

export async function restoreAuthSession(): Promise<RestoredAuthSession | null> {
  return requestRefreshedSession();
}

async function tryRefreshAccessToken(): Promise<boolean> {
  return Boolean(await requestRefreshedSession());
}

export async function apiFetch<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    headers?: Record<string, string>;
    skipAuth?: boolean;
  } = {},
): Promise<T> {
  const buildHeaders = () => {
    const h: Record<string, string> = { ...(options.headers || {}) };
    if (options.body !== undefined && !h['Content-Type']) {
      h['Content-Type'] = 'application/json';
    }
    if (!options.skipAuth && inMemoryAccessToken && !h['Authorization']) {
      h['Authorization'] = `Bearer ${inMemoryAccessToken}`;
    }
    return h;
  };

  let res = await fetch(path, {
    method: options.method || 'GET',
    headers: buildHeaders(),
    body:
      options.body !== undefined
        ? typeof options.body === 'string'
          ? options.body
          : JSON.stringify(options.body)
        : undefined,
  });

  if (res.status === 401 && !options.skipAuth && getRefreshToken()) {
    const refreshed = await tryRefreshAccessToken();
    if (refreshed) {
      res = await fetch(path, {
        method: options.method || 'GET',
        headers: buildHeaders(),
        body:
          options.body !== undefined
            ? typeof options.body === 'string'
              ? options.body
              : JSON.stringify(options.body)
            : undefined,
      });
    }
  }

  const contentType = res.headers.get('content-type') || '';
  const payload = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    const message =
      typeof payload === 'object' && payload !== null && 'error' in payload
        ? String((payload as { error: string }).error)
        : `Request failed (${res.status})`;
    throw new Error(message);
  }

  return payload as T;
}

export async function downloadCsvReport(reportType: string): Promise<void> {
  const headers: Record<string, string> = {};
  if (inMemoryAccessToken) {
    headers['Authorization'] = `Bearer ${inMemoryAccessToken}`;
  }
  const res = await fetch(`/api/reports/${encodeURIComponent(reportType)}?format=csv`, { headers });
  if (!res.ok) {
    throw new Error('Could not export report CSV.');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `schoolos-${reportType}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
