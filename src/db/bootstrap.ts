import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { roles, schools, users } from './schema.ts';
import { hashPassword } from '../lib/security.ts';
import { resolveEnvAdminCredentials } from '../lib/schoolLogic.ts';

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

  const envAdmin = resolveEnvAdminCredentials(process.env);
  const identifier = envAdmin.identifier || '';
  await db.insert(users).values({
    schoolId,
    roleId: adminRole.id,
    email: identifier.includes('@') ? identifier.toLowerCase() : 'setup@schoolos.local',
    loginCode: identifier && !identifier.includes('@') ? identifier.toUpperCase() : 'ADMIN-001',
    fullName: envAdmin.fullName || 'Administrator',
    passwordHash: envAdmin.configured && envAdmin.password ? hashPassword(envAdmin.password) : null,
    isActive: true,
  });
}
