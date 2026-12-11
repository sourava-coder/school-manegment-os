import express, { type Request } from 'express';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getTodayIsoDate, parsePortalRoute, type UserRoleName } from './src/lib/schoolLogic.ts';
import { apiApp } from './src/server/apiApp.ts';
import {
  buildLlmXml,
  buildRobotsTxt,
  buildSitemapXml,
  injectRouteSeoAndManifest,
  normalizeBaseUrl,
} from './src/lib/seoAndApk.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveRequestBaseUrl(req: Request): string {
  const forwardedHost = req.headers['x-forwarded-host'];
  const host = (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost) || req.get('host');
  if (host) {
    const forwardedProto = req.headers['x-forwarded-proto'];
    const rawProto = Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto;
    const proto = (rawProto ? rawProto.split(',')[0].trim() : req.protocol) || 'http';
    return normalizeBaseUrl(`${proto}://${host}`);
  }
  return normalizeBaseUrl(process.env['APP_URL']);
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const configuredPort = Number(process.env['PORT']);
  const PORT = Number.isInteger(configuredPort) && configuredPort > 0 ? configuredPort : 4173;

  app.set('trust proxy', 1);
  // Basic security headers (iFrame compatible — no X-Frame-Options)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Search Engine & AI Discovery Endpoints (live origin-aware, zero DB dependency)
  app.get('/robots.txt', (req, res) => {
    res.type('text/plain; charset=utf-8');
    res.send(buildRobotsTxt(resolveRequestBaseUrl(req)));
  });

  app.get('/sitemap.xml', (req, res) => {
    res.type('application/xml; charset=utf-8');
    res.send(buildSitemapXml(resolveRequestBaseUrl(req), getTodayIsoDate()));
  });

  app.get('/llm.xml', (req, res) => {
    res.type('application/xml; charset=utf-8');
    res.send(buildLlmXml(resolveRequestBaseUrl(req), getTodayIsoDate()));
  });

  app.use(apiApp);

  // Mount Vite middleware in development, static dist in production
  if (process.env['NODE_ENV'] !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
      },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.get('*', async (req, res, next) => {
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        const rawHtml = await fs.readFile(indexPath, 'utf-8');
        const portal = parsePortalRoute(req.path, req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '');
        const withSeo = injectRouteSeoAndManifest(rawHtml, portal, resolveRequestBaseUrl(req));
        const transformed = await vite.transformIndexHtml(req.originalUrl, withSeo);
        res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').end(transformed);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    const distIndexPath = path.join(distPath, 'index.html');
    app.use(
      express.static(distPath, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json');
          }
        },
      }),
    );
    app.get('*', async (req, res, next) => {
      try {
        const rawHtml = await fs.readFile(distIndexPath, 'utf-8');
        const portal = parsePortalRoute(req.path, req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '');
        const withSeo = injectRouteSeoAndManifest(rawHtml, portal, resolveRequestBaseUrl(req));
        res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').end(withSeo);
      } catch (err) {
        next(err);
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`School OS running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
