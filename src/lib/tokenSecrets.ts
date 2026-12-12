import crypto from 'node:crypto';

export type TokenSecretName = 'JWT_ACCESS_SECRET' | 'JWT_REFRESH_SECRET';

export function getTokenSecretConfigurationError(
  env: Record<string, string | undefined> = process.env,
): string | null {
  if (env['VERCEL'] !== '1' && env['NODE_ENV'] !== 'production') return null;

  const missing = (['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'] as const).filter(
    (name) => (env[name]?.trim().length || 0) < 32,
  );
  if (missing.length === 0) return null;

  return `Authentication secrets are missing or too short: ${missing.join(', ')}. Each must be at least 32 characters; set them in Vercel Project Settings > Environment Variables and redeploy.`;
}

export function resolveTokenSecret(
  name: TokenSecretName,
  env: Record<string, string | undefined> = process.env,
): string {
  const configuredSecret = env[name]?.trim();
  if (configuredSecret) {
    if (configuredSecret.length < 32) {
      throw new Error(`${name} must be at least 32 characters long.`);
    }
    return configuredSecret;
  }

  if (env['VERCEL'] === '1' || env['NODE_ENV'] === 'production') {
    throw new Error(`${name} must be set to a stable secret in the production environment.`);
  }

  return crypto.randomBytes(64).toString('hex');
}
