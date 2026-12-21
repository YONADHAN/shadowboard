import type { OtpPurpose } from '../config/constants.js';
import { getDatabase } from '../database/connection.js';
import type { OtpChallengeRow } from '../database/schema.js';

export interface CreateOtpChallengeInput {
  id: string;
  userId: string;
  purpose: OtpPurpose;
  otpHash: string;
  expiresAt: number;
  now: number;
}

export const otpRepository = {
  create(input: CreateOtpChallengeInput): void {
    getDatabase()
      .prepare(
        `INSERT INTO otp_challenges (id, user_id, purpose, otp_hash, expires_at, attempts, created_at)
         VALUES (@id, @userId, @purpose, @otpHash, @expiresAt, 0, @now)`,
      )
      .run(input);
  },

  findLatestForUser(userId: string, purpose: OtpPurpose): OtpChallengeRow | undefined {
    return getDatabase()
      .prepare(
        `SELECT * FROM otp_challenges
         WHERE user_id = ? AND purpose = ?
         ORDER BY created_at DESC, rowid DESC
         LIMIT 1`,
      )
      .get(userId, purpose) as OtpChallengeRow | undefined;
  },

  findActiveForUser(userId: string, purpose: OtpPurpose): OtpChallengeRow | undefined {
    return getDatabase()
      .prepare(
        `SELECT * FROM otp_challenges
         WHERE user_id = ? AND purpose = ? AND consumed_at IS NULL AND invalidated_at IS NULL
         ORDER BY created_at DESC, rowid DESC
         LIMIT 1`,
      )
      .get(userId, purpose) as OtpChallengeRow | undefined;
  },

  incrementAttempts(id: string, maxAttempts: number): boolean {
    const result = getDatabase()
      .prepare(
        `UPDATE otp_challenges
         SET attempts = attempts + 1
         WHERE id = ? AND consumed_at IS NULL AND invalidated_at IS NULL AND attempts < ?`,
      )
      .run(id, maxAttempts);
    return result.changes === 1;
  },

  consume(id: string, now: number): boolean {
    const result = getDatabase()
      .prepare(
        `UPDATE otp_challenges
         SET consumed_at = ?
         WHERE id = ? AND consumed_at IS NULL AND invalidated_at IS NULL AND expires_at > ?`,
      )
      .run(now, id, now);
    return result.changes === 1;
  },

  invalidateOutstandingForUser(userId: string, purpose: OtpPurpose, now: number): number {
    return getDatabase()
      .prepare(
        `UPDATE otp_challenges
         SET invalidated_at = ?
         WHERE user_id = ? AND purpose = ? AND consumed_at IS NULL AND invalidated_at IS NULL`,
      )
      .run(now, userId, purpose).changes;
  },
};
