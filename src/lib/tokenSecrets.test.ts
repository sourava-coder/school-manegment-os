import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveTokenSecret } from './tokenSecrets.ts';

test('uses the configured stable secret', () => {
  const secret = 'a'.repeat(64);
  assert.equal(resolveTokenSecret('JWT_ACCESS_SECRET', { JWT_ACCESS_SECRET: secret }), secret);
});

test('rejects missing secrets in production', () => {
  assert.throws(
    () => resolveTokenSecret('JWT_ACCESS_SECRET', { VERCEL: '1' }),
    /JWT_ACCESS_SECRET must be set to a stable secret/,
  );
  assert.throws(
    () => resolveTokenSecret('JWT_REFRESH_SECRET', { NODE_ENV: 'production' }),
    /JWT_REFRESH_SECRET must be set to a stable secret/,
  );
});

test('rejects short configured secrets', () => {
  assert.throws(
    () => resolveTokenSecret('JWT_REFRESH_SECRET', { JWT_REFRESH_SECRET: 'too-short' }),
    /JWT_REFRESH_SECRET must be at least 32 characters/,
  );
});

test('uses a fresh ephemeral secret only for development', () => {
  const first = resolveTokenSecret('JWT_ACCESS_SECRET', {});
  const second = resolveTokenSecret('JWT_ACCESS_SECRET', {});
  assert.match(first, /^[a-f0-9]{128}$/);
  assert.notEqual(first, second);
});
