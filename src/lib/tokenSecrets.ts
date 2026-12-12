import crypto from 'node:crypto';

export type TokenSecretName = 'JWT_ACCESS_SECRET' | 'JWT_REFRESH_SECRET';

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
