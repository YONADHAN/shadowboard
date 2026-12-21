import { getDatabase } from '../database/connection.js';
import type { EmailVerificationRow } from '../database/schema.js';

export interface CreateEmailVerificationInput {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: number;
  now: number;
}

export const verificationRepository = {
  create(input: CreateEmailVerificationInput): void {
    getDatabase()
      .prepare(
        `INSERT INTO email_verifications (id, user_id, token_hash, expires_at, created_at)
         VALUES (@id, @userId, @tokenHash, @expiresAt, @now)`,
      )
      .run(input);
  },

  findByTokenHash(tokenHash: string): EmailVerificationRow | undefined {
    return getDatabase()
      .prepare('SELECT * FROM email_verifications WHERE token_hash = ?')
      .get(tokenHash) as EmailVerificationRow | undefined;
  },

  consume(id: string, now: number): boolean {
    const result = getDatabase()
      .prepare(
        `UPDATE email_verifications
         SET verified_at = ?
         WHERE id = ? AND verified_at IS NULL AND invalidated_at IS NULL AND expires_at > ?`,
      )
      .run(now, id, now);
    return result.changes === 1;
  },

  invalidateOutstandingForUser(userId: string, now: number): number {
    return getDatabase()
      .prepare(
        `UPDATE email_verifications
         SET invalidated_at = ?
         WHERE user_id = ? AND verified_at IS NULL AND invalidated_at IS NULL`,
      )
      .run(now, userId).changes;
  },
};
