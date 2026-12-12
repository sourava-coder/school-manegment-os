import { eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { roles, schools, users } from './schema.ts';

let initializationPromise: Promise<void> | null = null;

const roleDefinitions: Array<{ name: string; description: string; permissions: string[] }> = [
  {
    name: 'admin',
    description: 'Manage organization settings, records, academics, fees, and personnel.',
    permissions: ['*'],
  },
  {
    name: 'faculty',
    description: 'Manage assigned classes, attendance, marks, and homework.',
    permissions: ['attendance:write_assigned', 'marks:write_assigned', 'homework:write_assigned', 'notices:read'],
  },
  {
    name: 'parent',
    description: 'Access linked student records, fees, results, and notifications.',
    permissions: ['children:read_linked', 'fees:pay_linked', 'leave:create_linked', 'notifications:read'],
  },
];

export function ensureSystemInitialized(): Promise<void> {
  if (!initializationPromise) {
    initializationPromise = initializeSystem().catch((error: unknown) => {
      initializationPromise = null;
      throw error;
    });
  }
  return initializationPromise;
}

async function initializeSystem(): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS public.id_card_templates (
      id SERIAL PRIMARY KEY,
      school_id INTEGER NOT NULL REFERENCES public.schools(id),
      card_type TEXT NOT NULL CHECK (card_type IN ('student','faculty')),
      template_name TEXT NOT NULL,
      orientation TEXT NOT NULL DEFAULT 'portrait',
      layout_style TEXT NOT NULL DEFAULT 'demo_crest',
      primary_color TEXT NOT NULL,
      secondary_color TEXT NOT NULL,
      accent_color TEXT NOT NULL,
      school_title TEXT NOT NULL,
      school_subtitle TEXT NOT NULL,
      card_title TEXT NOT NULL,
      academic_session TEXT NOT NULL,
      valid_until TEXT NOT NULL,
      school_address TEXT NOT NULL,
      helpline_phone TEXT NOT NULL,
      principal_name TEXT NOT NULL,
      principal_title TEXT NOT NULL,
      logo_url TEXT,
      background_image_url TEXT,
      signature_image_url TEXT,
      back_instructions JSONB NOT NULL DEFAULT '[]'::jsonb,
      field_config JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_by_user_id INTEGER REFERENCES public.users(id),
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
      UNIQUE (school_id, card_type)
    )
  `).catch((error: unknown) => {
    console.error('ID card template table initialization failed:', error);
  });
  const [existingSchool] = await db.select({ id: schools.id }).from(schools).limit(1);
  let schoolId = existingSchool?.id;
  if (!schoolId) {
    await db
      .insert(schools)
      .values({
        name: 'School OS',
        code: 'SCHOOL-OS',
        address: '',
        phone: '',
        email: '',
        workingDays: [],
        holidays: [],
        reminderScheduleDays: [],
      });
    const [createdSchool] = await db.select({ id: schools.id }).from(schools).limit(1);
    if (!createdSchool) {
      throw new Error('School OS workspace could not be initialized.');
    }
    schoolId = createdSchool.id;
  }

  for (const role of roleDefinitions) {
    const [existingRole] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, role.name)).limit(1);
    if (!existingRole) {
      await db.insert(roles).values(role);
    }
  }

  const [adminRole] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, 'admin')).limit(1);
  if (!adminRole) {
    throw new Error('Admin role could not be initialized.');
  }

  const [existingAdmin] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.roleId, adminRole.id))
    .limit(1);
  if (existingAdmin) return;

  // This is only an internal identity row; admin login credentials always come from the server environment.
  await db.insert(users).values({
    schoolId,
    roleId: adminRole.id,
    email: 'setup@schoolos.local',
    loginCode: null,
    fullName: 'Administrator',
    passwordHash: null,
    isActive: true,
  });
}
