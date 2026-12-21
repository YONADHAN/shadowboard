import type { SessionRevocationReason } from '../config/constants.js';
import { getDatabase } from '../database/connection.js';
import type { RefreshSessionRow } from '../database/schema.js';

export interface CreateRefreshSessionInput {
  id: string;
  userId: string;
  tokenHash: string;
  familyId: string;
  expiresAt: number;
  now: number;
}

export const refreshSessionRepository = {
  create(input: CreateRefreshSessionInput): void {
    getDatabase()
      .prepare(
        `INSERT INTO refresh_sessions (id, user_id, token_hash, family_id, expires_at, created_at)
         VALUES (@id, @userId, @tokenHash, @familyId, @expiresAt, @now)`,
      )
      .run(input);
  },

  findById(id: string): RefreshSessionRow | undefined {
    return getDatabase().prepare('SELECT * FROM refresh_sessions WHERE id = ?').get(id) as RefreshSessionRow | undefined;
  },

  findByTokenHash(tokenHash: string): RefreshSessionRow | undefined {
    return getDatabase()
      .prepare('SELECT * FROM refresh_sessions WHERE token_hash = ?')
      .get(tokenHash) as RefreshSessionRow | undefined;
  },

  markRotated(id: string, replacementId: string, now: number): boolean {
    const result = getDatabase()
      .prepare(
        `UPDATE refresh_sessions
         SET revoked_at = @now, revoked_reason = 'ROTATED', replaced_by_session_id = @replacementId, last_used_at = @now
         WHERE id = @id AND revoked_at IS NULL`,
      )
      .run({ id, replacementId, now });
    return result.changes === 1;
  },

  revoke(id: string, reason: SessionRevocationReason, now: number): boolean {
    const result = getDatabase()
      .prepare(
        `UPDATE refresh_sessions
         SET revoked_at = ?, revoked_reason = ?, last_used_at = COALESCE(last_used_at, ?)
         WHERE id = ? AND revoked_at IS NULL`,
      )
      .run(now, reason, now, id);
    return result.changes === 1;
  },

  revokeFamily(familyId: string, reason: SessionRevocationReason, now: number): number {
    return getDatabase()
      .prepare(
        `UPDATE refresh_sessions
         SET revoked_at = ?, revoked_reason = ?
         WHERE family_id = ? AND revoked_at IS NULL`,
      )
      .run(now, reason, familyId).changes;
  },

  revokeAllForUser(userId: string, reason: SessionRevocationReason, now: number): number {
    return getDatabase()
      .prepare(
        `UPDATE refresh_sessions
         SET revoked_at = ?, revoked_reason = ?
         WHERE user_id = ? AND revoked_at IS NULL`,
      )
      .run(now, reason, userId).changes;
  },

  countActiveForUser(userId: string, now: number): number {
    const row = getDatabase()
      .prepare('SELECT COUNT(*) AS count FROM refresh_sessions WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?')
      .get(userId, now) as { count: number };
    return row.count;
  },

  deleteExpiredBefore(cutoff: number): number {
    return getDatabase().prepare('DELETE FROM refresh_sessions WHERE expires_at < ?').run(cutoff).changes;
  },
};
