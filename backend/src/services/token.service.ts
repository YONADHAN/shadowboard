import { randomUUID } from 'node:crypto';
import { AUTH, ERROR_CODES, type SessionRevocationReason, type UserRole } from '../config/constants.js';
import { env } from '../config/env.js';
import { runInTransaction } from '../database/connection.js';
import type { UserRow } from '../database/schema.js';
import { refreshSessionRepository } from '../repositories/refresh-session.repository.js';
import { userRepository } from '../repositories/user.repository.js';
import { ApiError } from '../utils/api-error.js';
import { logger } from '../utils/logger.js';
import { generateOpaqueToken, hashSecret, signAccessToken } from '../utils/token.js';

export interface IssuedAccessToken {
  accessToken: string;
  expiresIn: number;
}

export interface IssuedRefreshToken {
  refreshToken: string;
  sessionId: string;
  familyId: string;
  expiresAt: number;
}

export interface RotationResult extends IssuedAccessToken {
  user: UserRow;
  refresh: IssuedRefreshToken;
}

type RotationOutcome =
  | { status: 'rotated'; user: UserRow; refresh: IssuedRefreshToken }
  | { status: 'not_found' }
  | { status: 'expired' }
  | { status: 'revoked' }
  | { status: 'reused'; familyId: string; userId: string }
  | { status: 'user_inactive' };

function hashRefreshToken(token: string): string {
  return hashSecret(`refresh:${token}`);
}

function refreshTtlMs(): number {
  return env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;
}

function insertSession(userId: string, familyId: string, now: number): IssuedRefreshToken {
  const refreshToken = generateOpaqueToken(AUTH.REFRESH_TOKEN_BYTES);
  const sessionId = randomUUID();
  const expiresAt = now + refreshTtlMs();
  refreshSessionRepository.create({
    id: sessionId,
    userId,
    tokenHash: hashRefreshToken(refreshToken),
    familyId,
    expiresAt,
    now,
  });
  return { refreshToken, sessionId, familyId, expiresAt };
}

export const tokenService = {
  async issueAccessToken(user: { id: string; role: UserRole }): Promise<IssuedAccessToken> {
    const signed = await signAccessToken(user);
    return { accessToken: signed.token, expiresIn: signed.expiresIn };
  },

  createSessionFamily(userId: string, now: number = Date.now()): IssuedRefreshToken {
    return runInTransaction(() => insertSession(userId, randomUUID(), now));
  },

  async rotateRefreshToken(refreshToken: string): Promise<RotationResult> {
    const now = Date.now();
    const tokenHash = hashRefreshToken(refreshToken);

    const outcome = runInTransaction((): RotationOutcome => {
      const session = refreshSessionRepository.findByTokenHash(tokenHash);
      if (!session) {
        return { status: 'not_found' };
      }

      if (session.revoked_at !== null) {
        if (session.replaced_by_session_id !== null) {
          refreshSessionRepository.revokeFamily(session.family_id, 'REUSE_DETECTED', now);
          return { status: 'reused', familyId: session.family_id, userId: session.user_id };
        }
        return { status: 'revoked' };
      }

      if (session.expires_at <= now) {
        return { status: 'expired' };
      }

      const user = userRepository.findById(session.user_id);
      if (!user || user.is_active !== 1 || user.is_email_verified !== 1) {
        refreshSessionRepository.revokeFamily(session.family_id, 'ACCOUNT_INACTIVE', now);
        return { status: 'user_inactive' };
      }

      const replacement = insertSession(user.id, session.family_id, now);
      if (!refreshSessionRepository.markRotated(session.id, replacement.sessionId, now)) {
        throw ApiError.internal('Refresh session rotation conflict');
      }
      return { status: 'rotated', user, refresh: replacement };
    });

    switch (outcome.status) {
      case 'rotated': {
        const access = await this.issueAccessToken(outcome.user);
        return { ...access, user: outcome.user, refresh: outcome.refresh };
      }
      case 'reused':
        logger.warn({ userId: outcome.userId, familyId: outcome.familyId }, 'Refresh token reuse detected; family revoked');
        throw ApiError.unauthorized('Refresh token has already been used', ERROR_CODES.REFRESH_TOKEN_REUSED);
      case 'expired':
        throw ApiError.unauthorized('Refresh token has expired', ERROR_CODES.REFRESH_TOKEN_EXPIRED);
      case 'revoked':
        throw ApiError.unauthorized('Refresh token has been revoked', ERROR_CODES.REFRESH_TOKEN_REVOKED);
      case 'user_inactive':
        throw ApiError.unauthorized('Session is no longer valid', ERROR_CODES.REFRESH_TOKEN_REVOKED);
      default:
        throw ApiError.unauthorized('Refresh token is invalid', ERROR_CODES.REFRESH_TOKEN_INVALID);
    }
  },

  revokeSessionByToken(refreshToken: string, reason: SessionRevocationReason): boolean {
    const now = Date.now();
    return runInTransaction(() => {
      const session = refreshSessionRepository.findByTokenHash(hashRefreshToken(refreshToken));
      if (!session) {
        return false;
      }
      return refreshSessionRepository.revoke(session.id, reason, now);
    });
  },

  revokeAllSessionsForUser(userId: string, reason: SessionRevocationReason): number {
    return refreshSessionRepository.revokeAllForUser(userId, reason, Date.now());
  },
};
