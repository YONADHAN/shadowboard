import type { UserRole } from '../config/constants.js';
import { getDatabase } from '../database/connection.js';
import type { UserRow } from '../database/schema.js';

export interface CreateUserInput {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  isEmailVerified: boolean;
  now: number;
}

export interface UserCounts {
  total: number;
  admins: number;
  verified: number;
  active: number;
}

export const userRepository = {
  create(input: CreateUserInput): UserRow {
    getDatabase()
      .prepare(
        `INSERT INTO users (id, name, email, password_hash, role, is_email_verified, is_active, created_at, updated_at)
         VALUES (@id, @name, @email, @passwordHash, @role, @isEmailVerified, 1, @now, @now)`,
      )
      .run({ ...input, isEmailVerified: input.isEmailVerified ? 1 : 0 });
    return this.findById(input.id) as UserRow;
  },

  findById(id: string): UserRow | undefined {
    return getDatabase().prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
  },

  findByEmail(normalizedEmail: string): UserRow | undefined {
    return getDatabase().prepare('SELECT * FROM users WHERE email = ?').get(normalizedEmail) as UserRow | undefined;
  },

  existsByEmail(normalizedEmail: string): boolean {
    return getDatabase().prepare('SELECT 1 FROM users WHERE email = ?').get(normalizedEmail) !== undefined;
  },

  markEmailVerified(id: string, now: number): boolean {
    const result = getDatabase()
      .prepare('UPDATE users SET is_email_verified = 1, updated_at = ? WHERE id = ? AND is_email_verified = 0')
      .run(now, id);
    return result.changes === 1;
  },

  updatePasswordHash(id: string, passwordHash: string, now: number): void {
    getDatabase().prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(passwordHash, now, id);
  },

  setActive(id: string, isActive: boolean, now: number): void {
    getDatabase()
      .prepare('UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?')
      .run(isActive ? 1 : 0, now, id);
  },

  setRole(id: string, role: UserRole, now: number): void {
    getDatabase().prepare('UPDATE users SET role = ?, updated_at = ? WHERE id = ?').run(role, now, id);
  },

  countSummary(): UserCounts {
    return getDatabase()
      .prepare(
        `SELECT COUNT(*) AS total,
                COALESCE(SUM(CASE WHEN role = 'ADMIN' THEN 1 ELSE 0 END), 0) AS admins,
                COALESCE(SUM(is_email_verified), 0) AS verified,
                COALESCE(SUM(is_active), 0) AS active
         FROM users`,
      )
      .get() as UserCounts;
  },
};
