import type { Request, Response } from 'express';
import { resolveDatabaseConnectionConfig } from '../src/lib/schoolLogic.ts';

export function restoreApiRequestUrl(url: string, host = 'localhost'): string {
  const requestUrl = new URL(url, `http://${host}`);
  const originalPath = requestUrl.searchParams.get('__vercel_api_path');

  if (!originalPath?.startsWith('/api/')) return url;

  requestUrl.searchParams.delete('__vercel_api_path');
  const query = requestUrl.searchParams.toString();
  return `${originalPath}${query ? `?${query}` : ''}`;
}

export function getApiConfigurationError(env: Record<string, string | undefined>): string | null {
  const isProduction = env['VERCEL'] === '1' || env['NODE_ENV'] === 'production';
  if (!isProduction) return null;

  const missing: string[] = [];
  const dbConfig = resolveDatabaseConnectionConfig(env);
  if (
    !dbConfig.connectionString &&
    !(dbConfig.host && dbConfig.user && dbConfig.database)
  ) {
    missing.push('SUPABASE_DATABASE_URL (or complete SQL_* settings)');
  }

  for (const name of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'] as const) {
    if ((env[name]?.trim().length || 0) < 32) {
      missing.push(`${name} (at least 32 characters)`);
    }
  }

  return missing.length
    ? `Server configuration is incomplete: ${missing.join(', ')}. Set these in Vercel Project Settings > Environment Variables, then redeploy.`
    : null;
}

export default async function handler(req: Request, res: Response): Promise<void> {
  const configError = getApiConfigurationError(process.env);
  if (configError) {
    res.status(503).json({ error: configError });
    return;
  }

  req.url = restoreApiRequestUrl(req.url || '/', req.headers.host || 'localhost');
  try {
    const { apiApp } = await import('../src/server/apiApp.ts');
    apiApp(req, res);
  } catch (error) {
    console.error('API startup failed:', error);
    res.status(503).json({
      error: 'API could not start. Check the Vercel Function logs for the startup error.',
    });
  }
}
