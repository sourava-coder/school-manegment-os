import type { Request, Response } from 'express';
import { apiApp } from '../src/server/apiApp.ts';

export function restoreApiRequestUrl(url: string, host = 'localhost'): string {
  const requestUrl = new URL(url, `http://${host}`);
  const originalPath = requestUrl.searchParams.get('__vercel_api_path');

  if (!originalPath?.startsWith('/api/') && !originalPath?.startsWith('/v/')) return url;

  requestUrl.searchParams.delete('__vercel_api_path');
  const query = requestUrl.searchParams.toString();
  return `${originalPath}${query ? `?${query}` : ''}`;
}

export default function handler(req: Request, res: Response): void {
  req.url = restoreApiRequestUrl(req.url || '/', req.headers.host || 'localhost');
  apiApp(req, res);
}
