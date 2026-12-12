import test from 'node:test';
import assert from 'node:assert/strict';
import { clearAuthTokens, getAccessToken, getRefreshToken, restoreAuthSession } from './api.ts';

test('restores a rotated refresh-token session from sessionStorage after page reload', async () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalFetch = globalThis.fetch;
  const values = new Map<string, string>([['schoolos_refresh_token', 'previous-refresh-token']]);
  const sessionStorage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };

  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { sessionStorage },
  });
  clearAuthTokens();
  values.set('schoolos_refresh_token', 'previous-refresh-token');
  globalThis.fetch = async (_input: RequestInfo | URL, init?: RequestInit) => {
    assert.equal(JSON.parse(String(init?.body)).refreshToken, 'previous-refresh-token');
    return new Response(
      JSON.stringify({ accessToken: 'restored-access-token', refreshToken: 'rotated-refresh-token' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    const session = await restoreAuthSession();
    assert.ok(session);
    assert.equal(session.accessToken, 'restored-access-token');
    assert.equal(getAccessToken(), 'restored-access-token');
    assert.equal(getRefreshToken(), 'rotated-refresh-token');
    assert.equal(values.get('schoolos_refresh_token'), 'rotated-refresh-token');

    clearAuthTokens();
    assert.equal(values.has('schoolos_refresh_token'), false);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalWindow) {
      Object.defineProperty(globalThis, 'window', originalWindow);
    } else {
      Reflect.deleteProperty(globalThis, 'window');
    }
    clearAuthTokens();
  }
});
