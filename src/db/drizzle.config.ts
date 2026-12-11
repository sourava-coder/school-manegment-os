import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const supabaseDbUrl = process.env['SUPABASE_DATABASE_URL']?.trim() || process.env['DATABASE_URL']?.trim();

const dbCredentials =
  supabaseDbUrl && !supabaseDbUrl.includes('YOUR_PROJECT_REF')
    ? { url: supabaseDbUrl }
    : {
        host: process.env['SQL_HOST'] || 'localhost',
        user: process.env['SQL_ADMIN_USER'] || process.env['SQL_USER'] || 'postgres',
        password: process.env['SQL_ADMIN_PASSWORD'] || process.env['SQL_PASSWORD'] || '',
        database: process.env['SQL_DB_NAME'] || 'postgres',
        ssl: false,
      };

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials,
  verbose: true,
});
