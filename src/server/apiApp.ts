import express, { type NextFunction, type Request, type Response } from 'express';
import { ensureSystemInitialized } from '../db/bootstrap.ts';
import { databaseConfigurationError, dbProvider } from '../db/index.ts';
import { authRouter } from './routes/auth.ts';
import {
  adminRouter,
  classesRouter,
  facultyRouter,
  sectionsRouter,
  studentsRouter,
} from './routes/admin.ts';
import { attendanceRouter } from './routes/attendance.ts';
import { feesRouter, paymentsRouter } from './routes/fees.ts';
import {
  academicsRouter,
  announcementsRouter,
  examinationsRouter,
  notificationsRouter,
  parentsRouter,
  reportsRouter,
} from './routes/academics.ts';
import { profileRequestsRouter } from './routes/profileRequests.ts';
import { idCardsRouter } from './routes/idCards.ts';
import { rateLimit } from '../middleware/auth.ts';
import { buildSingleAppAndroidConfig, normalizeBaseUrl } from '../lib/seoAndApk.ts';
import { getTokenSecretConfigurationError } from '../lib/tokenSecrets.ts';
import type { UserRoleName } from '../lib/schoolLogic.ts';

export const apiApp = express();

function isValidPortalParam(value: string): value is UserRoleName {
  return value === 'admin' || value === 'faculty' || value === 'parent';
}

function resolveApiBaseUrl(req: Request): string {
  const forwardedHost = req.headers['x-forwarded-host'];
  const host = (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost) || req.get('host');
  if (!host) return normalizeBaseUrl(process.env['APP_URL']);

  const forwardedProto = req.headers['x-forwarded-proto'];
  const rawProto = Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto;
  const proto = (rawProto ? rawProto.split(',')[0].trim() : req.protocol) || 'http';
  return normalizeBaseUrl(`${proto}://${host}`);
}

apiApp.set('trust proxy', 1);
apiApp.use(express.json({ limit: '6mb' }));
apiApp.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
apiApp.use((req, _res, next) => {
  if (
    process.env['VERCEL'] &&
    req.path !== '/api' &&
    !req.path.startsWith('/api/') &&
    !req.path.startsWith('/v/')
  ) {
    req.url = `/api${req.url.startsWith('/') ? '' : '/'}${req.url}`;
  }
  next();
});

apiApp.use('/api', rateLimit(60_000, 240), async (_req, res, next) => {
  if (_req.path === '/auth/admin-status') {
    next();
    return;
  }

  const tokenConfigurationError = getTokenSecretConfigurationError();
  if (tokenConfigurationError) {
    res.status(503).json({ error: tokenConfigurationError });
    return;
  }
  if (databaseConfigurationError) {
    res.status(503).json({ error: databaseConfigurationError });
    return;
  }

  try {
    await ensureSystemInitialized();
    next();
  } catch (error) {
    console.error('Database initialization failed:', error);
    res.status(503).json({
      error: 'Database startup failed. Verify SUPABASE_DATABASE_URL and run supabase/schema.sql in the Supabase SQL Editor.',
    });
  }
});

apiApp.use('/api/auth', authRouter);
apiApp.use('/api/admin', adminRouter);
apiApp.use('/api/classes', classesRouter);
apiApp.use('/api/sections', sectionsRouter);
apiApp.use('/api/students', studentsRouter);
apiApp.use('/api/faculty', facultyRouter);
apiApp.use('/api/attendance', attendanceRouter);
apiApp.use('/api/fees', feesRouter);
apiApp.use('/api/payments', paymentsRouter);
apiApp.use('/api/examinations', examinationsRouter);
apiApp.use('/api/academics', academicsRouter);
apiApp.use('/api/announcements', announcementsRouter);
apiApp.use('/api/notifications', notificationsRouter);
apiApp.use('/api/parents', parentsRouter);
apiApp.use('/api/reports', reportsRouter);
apiApp.use('/api/profile-requests', profileRequestsRouter);
apiApp.use('/api/id-cards', idCardsRouter);
apiApp.use('/v', idCardsRouter);

apiApp.get('/api/download/android-apk-kit/:portal', (req, res) => {
  const rawPortal = String(req.params['portal'] || '').trim().toLowerCase();
  if (!isValidPortalParam(rawPortal)) {
    res.status(400).json({ error: 'Invalid app target. Choose admin, faculty, or parent.' });
    return;
  }

  const config = buildSingleAppAndroidConfig(rawPortal, resolveApiBaseUrl(req));
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="schoolos-${rawPortal}-android-apk-kit.json"`);
  res.send(
    JSON.stringify(
      {
        appName: config.appName,
        isolatedPortalOnly: config.portal,
        androidPackageId: config.packageId,
        appUrl: config.appUrl,
        manifestUrl: config.manifestUrl,
        pwaBuilderOnlineApkUrl: config.pwaBuilderUrl,
        instructions: [
          `This kit builds a standalone Android .APK containing ONLY ${config.appName} (${config.route}).`,
          'Option 1 (Fastest — No Android Studio needed): Open pwaBuilderOnlineApkUrl in your browser and click Package for Stores -> Android to download the signed .apk.',
          'Option 2 (CLI with Google Bubblewrap): Save the twaManifest object as twa-manifest.json and run the buildCommands with Node.js + JDK installed.',
        ],
        buildCommands: config.buildCommands,
        twaManifest: config.twaManifest,
      },
      null,
      2,
    ),
  );
});

apiApp.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'school-os-api', database: dbProvider });
});
apiApp.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});
apiApp.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled API error:', error);
  res.status(500).json({ error: 'An unexpected server error occurred. Please try again.' });
});
