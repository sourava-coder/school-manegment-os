import assert from 'node:assert/strict';
import test from 'node:test';
import { getApiConfigurationError, restoreApiRequestUrl } from '../../api/index.ts';

test('reports required production environment variables before loading the API', () => {
  const error = getApiConfigurationError({ VERCEL: '1' });

  assert.match(error || '', /SUPABASE_DATABASE_URL/);
  assert.match(error || '', /JWT_ACCESS_SECRET/);
  assert.match(error || '', /JWT_REFRESH_SECRET/);
  assert.match(error || '', /redeploy/);
});

test('allows production startup when database and stable token secrets are configured', () => {
  assert.equal(
    getApiConfigurationError({
      VERCEL: '1',
      SUPABASE_DATABASE_URL: 'postgresql://user:password@db.example.com:6543/postgres',
      JWT_ACCESS_SECRET: 'a'.repeat(32),
      JWT_REFRESH_SECRET: 'b'.repeat(32),
    }),
    null,
  );
});

test('restores nested API path and preserves query parameters after Vercel rewrite', () => {
  assert.equal(
    restoreApiRequestUrl('/api/index?__vercel_api_path=%2Fapi%2Fauth%2Flogin&next=2'),
    '/api/auth/login?next=2',
  );
});

test('does not rewrite a forwarding path outside the API namespace', () => {
  const url = '/api/index?__vercel_api_path=%2Fadmin%2Flogin';
  assert.equal(restoreApiRequestUrl(url), url);
});
