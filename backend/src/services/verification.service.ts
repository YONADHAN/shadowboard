import { randomUUID } from 'node:crypto';
import { AUTH, ERROR_CODES, OTP_PURPOSE } from '../config/constants.js';
import { env } from '../config/env.js';
import { runInTransaction } from '../database/connection.js';
import type { UserRow } from '../database/schema.js';
import { userRepository } from '../repositories/user.repository.js';
import { verificationRepository } from '../repositories/verification.repository.js';
import { ApiError } from '../utils/api-error.js';
import { logger } from '../utils/logger.js';
import { generateOpaqueToken, hashSecret } from '../utils/token.js';
import { emailService } from './email.service.js';
import { otpService } from './otp.service.js';

export interface IssuedVerification {
  token: string;
  otp: string;
}

export interface VerifiedEmailResult {
  userId: string;
}

export const RESEND_VERIFICATION_MESSAGE =
  'If an account with that email exists and still needs verification, a new verification email has been sent.';

type TokenConsumeOutcome = 'verified' | 'not_found' | 'expired' | 'used' | 'invalidated';

function hashVerificationToken(token: string): string {
  return hashSecret(`email-verification:${token}`);
}

function finalizeEmailVerification(userId: string, now: number): void {
  userRepository.markEmailVerified(userId, now);
  verificationRepository.invalidateOutstandingForUser(userId, now);
  otpService.invalidateOutstanding(userId, OTP_PURPOSE.EMAIL_VERIFICATION, now);
}

export const verificationService = {
  issueVerification(userId: string, now: number = Date.now()): IssuedVerification {
    return runInTransaction(() => {
      verificationRepository.invalidateOutstandingForUser(userId, now);
      const token = generateOpaqueToken(AUTH.VERIFICATION_TOKEN_BYTES);
      verificationRepository.create({
        id: randomUUID(),
        userId,
        tokenHash: hashVerificationToken(token),
        expiresAt: now + env.EMAIL_VERIFICATION_TTL_MINUTES * 60 * 1000,
        now,
      });
      const { otp } = otpService.issueChallenge(userId, OTP_PURPOSE.EMAIL_VERIFICATION, now);
      return { token, otp };
    });
  },

  issueAndSendVerification(user: Pick<UserRow, 'id' | 'email' | 'name'>): void {
    const { token, otp } = this.issueVerification(user.id);
    void emailService.sendVerificationEmail({
      to: user.email,
      name: user.name,
      token,
      otp,
      tokenExpiresInMinutes: env.EMAIL_VERIFICATION_TTL_MINUTES,
      otpExpiresInMinutes: env.OTP_TTL_MINUTES,
    });
  },

  verifyWithToken(token: string): VerifiedEmailResult {
    const now = Date.now();
    const tokenHash = hashVerificationToken(token);

    const outcome = runInTransaction((): { status: TokenConsumeOutcome; userId?: string } => {
      const record = verificationRepository.findByTokenHash(tokenHash);
      if (!record) {
        return { status: 'not_found' };
      }
      if (record.verified_at !== null) {
        return { status: 'used' };
      }
      if (record.invalidated_at !== null) {
        return { status: 'invalidated' };
      }
      if (record.expires_at <= now) {
        return { status: 'expired' };
      }
      if (!verificationRepository.consume(record.id, now)) {
        return { status: 'used' };
      }
      finalizeEmailVerification(record.user_id, now);
      return { status: 'verified', userId: record.user_id };
    });

    switch (outcome.status) {
      case 'verified':
        logger.info({ userId: outcome.userId, method: 'token' }, 'Email verified');
        return { userId: outcome.userId as string };
      case 'used':
        throw ApiError.badRequest('This verification link has already been used', ERROR_CODES.VERIFICATION_TOKEN_USED);
      case 'expired':
        throw ApiError.badRequest('This verification link has expired. Request a new one.', ERROR_CODES.VERIFICATION_TOKEN_EXPIRED);
      default:
        throw ApiError.badRequest('This verification link is invalid', ERROR_CODES.INVALID_VERIFICATION_TOKEN);
    }
  },

  verifyWithOtp(email: string, otp: string): VerifiedEmailResult {
    const now = Date.now();
    const invalid = ApiError.badRequest(
      'The verification code is invalid or has expired. Request a new code if needed.',
      ERROR_CODES.INVALID_OTP,
    );

    const user = userRepository.findByEmail(email);
    if (!user || user.is_email_verified === 1) {
      throw invalid;
    }

    const outcome = runInTransaction(() => {
      const result = otpService.verifyChallenge(user.id, OTP_PURPOSE.EMAIL_VERIFICATION, otp, now);
      if (result.status === 'verified') {
        finalizeEmailVerification(user.id, now);
      }
      return result;
    });

    if (outcome.status !== 'verified') {
      logger.info({ userId: user.id, reason: outcome.status }, 'Email OTP verification rejected');
      throw invalid;
    }
    logger.info({ userId: user.id, method: 'otp' }, 'Email verified');
    return { userId: user.id };
  },

  resendVerification(email: string): void {
    const user = userRepository.findByEmail(email);
    if (!user || user.is_active !== 1 || user.is_email_verified === 1) {
      return;
    }
    if (otpService.getResendCooldownRemainingMs(user.id, OTP_PURPOSE.EMAIL_VERIFICATION) > 0) {
      logger.info({ userId: user.id }, 'Verification resend suppressed by cooldown');
      return;
    }
    this.issueAndSendVerification(user);
  },
};
