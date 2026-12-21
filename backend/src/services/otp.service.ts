import { randomUUID } from 'node:crypto';
import { AUTH, type OtpPurpose } from '../config/constants.js';
import { env } from '../config/env.js';
import { runInTransaction } from '../database/connection.js';
import { otpRepository } from '../repositories/otp.repository.js';
import { generateNumericOtp, hashSecret, safeEqualHex } from '../utils/token.js';

export interface IssuedOtp {
  otp: string;
  challengeId: string;
  expiresAt: number;
}

export type OtpVerificationResult =
  | { status: 'verified'; challengeId: string }
  | { status: 'invalid' }
  | { status: 'expired' }
  | { status: 'attempts_exceeded' }
  | { status: 'not_found' };

function hashOtp(userId: string, purpose: OtpPurpose, otp: string): string {
  return hashSecret(`otp:${purpose}:${userId}:${otp}`);
}

export const otpService = {
  getResendCooldownRemainingMs(userId: string, purpose: OtpPurpose, now: number = Date.now()): number {
    const latest = otpRepository.findLatestForUser(userId, purpose);
    if (!latest) {
      return 0;
    }
    const availableAt = latest.created_at + env.OTP_RESEND_COOLDOWN_SECONDS * 1000;
    return Math.max(0, availableAt - now);
  },

  issueChallenge(userId: string, purpose: OtpPurpose, now: number = Date.now()): IssuedOtp {
    return runInTransaction(() => {
      otpRepository.invalidateOutstandingForUser(userId, purpose, now);
      const otp = generateNumericOtp(AUTH.OTP_LENGTH);
      const challengeId = randomUUID();
      const expiresAt = now + env.OTP_TTL_MINUTES * 60 * 1000;
      otpRepository.create({ id: challengeId, userId, purpose, otpHash: hashOtp(userId, purpose, otp), expiresAt, now });
      return { otp, challengeId, expiresAt };
    });
  },

  verifyChallenge(userId: string, purpose: OtpPurpose, otp: string, now: number = Date.now()): OtpVerificationResult {
    return runInTransaction((): OtpVerificationResult => {
      const challenge = otpRepository.findActiveForUser(userId, purpose);
      if (!challenge) {
        return { status: 'not_found' };
      }
      if (challenge.expires_at <= now) {
        return { status: 'expired' };
      }
      if (!otpRepository.incrementAttempts(challenge.id, env.OTP_MAX_ATTEMPTS)) {
        return { status: 'attempts_exceeded' };
      }
      if (!safeEqualHex(challenge.otp_hash, hashOtp(userId, purpose, otp))) {
        return { status: 'invalid' };
      }
      if (!otpRepository.consume(challenge.id, now)) {
        return { status: 'invalid' };
      }
      return { status: 'verified', challengeId: challenge.id };
    });
  },

  invalidateOutstanding(userId: string, purpose: OtpPurpose, now: number = Date.now()): void {
    otpRepository.invalidateOutstandingForUser(userId, purpose, now);
  },
};
