import assert from 'node:assert/strict';
import test from 'node:test';
import { restoreApiRequestUrl } from '../../api/index.ts';

test('restores nested API path and preserves query parameters after Vercel rewrite', () => {
  assert.equal(
    restoreApiRequestUrl('/api/index?__vercel_api_path=%2Fapi%2Fauth%2Flogin&next=2'),
    '/api/auth/login?next=2',
  );
});

test('restores legacy QR verification paths after Vercel rewrite', () => {
  assert.equal(
    restoreApiRequestUrl('/api/index?__vercel_api_path=%2Fv%2Fs%2FSTU-001&source=qr'),
    '/v/s/STU-001?source=qr',
  );
});

test('does not rewrite a forwarding path outside the API namespace', () => {
  const url = '/api/index?__vercel_api_path=%2Fadmin%2Flogin';
  assert.equal(restoreApiRequestUrl(url), url);
});
