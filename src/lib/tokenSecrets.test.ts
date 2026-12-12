import test from 'node:test';
import assert from 'node:assert/strict';
import { getTokenSecretConfigurationError, resolveTokenSecret } from './tokenSecrets.ts';

test('reports production token configuration without exposing secret values', () => {
  const error = getTokenSecretConfigurationError({
    VERCEL: '1',
    JWT_ACCESS_SECRET: 'too-short',
  });

  assert.match(error || '', /JWT_ACCESS_SECRET/);
  assert.match(error || '', /JWT_REFRESH_SECRET/);
  assert.doesNotMatch(error || '', /too-short/);
  assert.equal(
    getTokenSecretConfigurationError({
      VERCEL: '1',
      JWT_ACCESS_SECRET: 'a'.repeat(32),
      JWT_REFRESH_SECRET: 'b'.repeat(32),
    }),
    null,
  );
});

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
