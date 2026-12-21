import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { ROLE } from '../config/constants.js';
import { env } from '../config/env.js';
import { closeDatabase, openDatabase, runInTransaction } from '../database/connection.js';
import { runMigrations } from '../database/init.js';
import { userRepository } from '../repositories/user.repository.js';
import { emailSchema, passwordSchema } from '../schemas/auth.schema.js';
import { hashPassword } from '../utils/password.js';

const seedSchema = z.object({
  ADMIN_NAME: z.string().trim().min(1).max(100).default('Administrator'),
  ADMIN_EMAIL: emailSchema,
  ADMIN_PASSWORD: passwordSchema,
});

function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  closeDatabase();
  process.exit(1);
}

const parsed = seedSchema.safeParse(process.env);
if (!parsed.success) {
  fail(
    `Invalid admin seed configuration:\n${parsed.error.issues.map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`).join('\n')}`,
  );
}

const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD } = parsed.data;
const promoteExisting = process.argv.includes('--promote');

const db = openDatabase(env.DATABASE_PATH);
runMigrations(db);

const existing = userRepository.findByEmail(ADMIN_EMAIL);
if (existing) {
  if (existing.role === ROLE.ADMIN) {
    process.stdout.write(`Admin ${ADMIN_EMAIL} already exists; nothing to do.\n`);
    closeDatabase();
    process.exit(0);
  }
  if (!promoteExisting) {
    fail(`User ${ADMIN_EMAIL} exists with role ${existing.role}. Re-run with --promote to grant ADMIN explicitly.`);
  }
  runInTransaction(() => {
    const now = Date.now();
    userRepository.setRole(existing.id, ROLE.ADMIN, now);
    userRepository.markEmailVerified(existing.id, now);
  });
  process.stdout.write(`Promoted ${ADMIN_EMAIL} to ADMIN.\n`);
  closeDatabase();
  process.exit(0);
}

const passwordHash = await hashPassword(ADMIN_PASSWORD);
userRepository.create({
  id: randomUUID(),
  name: ADMIN_NAME,
  email: ADMIN_EMAIL,
  passwordHash,
  role: ROLE.ADMIN,
  isEmailVerified: true,
  now: Date.now(),
});
process.stdout.write(`Created admin ${ADMIN_EMAIL}.\n`);
closeDatabase();
