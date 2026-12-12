import * as dotenv from 'dotenv';
import fs from 'node:fs/promises';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { Pool } from 'pg';
import * as schema from './schema.ts';
import { resolveDatabaseConnectionConfig } from '../lib/schoolLogic.ts';

dotenv.config({ path: '.env.local' });
dotenv.config();

const dbConfig = resolveDatabaseConnectionConfig(process.env);

const useExternalPostgres = Boolean(
  dbConfig.connectionString || (dbConfig.host && dbConfig.user && dbConfig.database),
);
const isVercelDeployment = process.env['VERCEL'] === '1';

export const databaseConfigurationError =
  isVercelDeployment && !useExternalPostgres
    ? 'Vercel deployment requires SUPABASE_DATABASE_URL or external PostgreSQL connection settings. Set it in Vercel Project Settings > Environment Variables and redeploy.'
    : null;

let dbProvider: 'postgres' | 'supabase' | 'pglite' = dbConfig.provider;
let pool: Pool | null = null;
let db: ReturnType<typeof drizzle> | ReturnType<typeof drizzlePglite>;

if (useExternalPostgres || isVercelDeployment) {
  dbProvider = dbConfig.provider;
  pool = dbConfig.connectionString
    ? new Pool({
        connectionString: dbConfig.connectionString,
        ssl: dbConfig.ssl,
        max: isVercelDeployment ? 2 : 15,
        idleTimeoutMillis: isVercelDeployment ? 10_000 : 30_000,
        connectionTimeoutMillis: 10_000,
      })
    : new Pool({
        host: dbConfig.host,
        user: dbConfig.user,
        password: dbConfig.password,
        database: dbConfig.database,
        ssl: dbConfig.ssl,
        max: isVercelDeployment ? 2 : 15,
        idleTimeoutMillis: isVercelDeployment ? 10_000 : 30_000,
        connectionTimeoutMillis: 10_000,
      });
  db = drizzle(pool, { schema });
} else {
  const pglite = new PGlite(path.resolve(process.cwd(), '.pglite'));
  const schemaSql = await fs.readFile(path.resolve(process.cwd(), 'supabase', 'schema.sql'), 'utf8');
  await pglite.exec(schemaSql);
  dbProvider = 'pglite';
  db = drizzlePglite(pglite, { schema });
}

export { dbProvider, pool, db };
