import { randomUUID } from 'node:crypto';
import { ERROR_CODES, ROLE, type UserRole } from '../config/constants.js';
import type { UserRow } from '../database/schema.js';
import { userRepository } from '../repositories/user.repository.js';
import type { LoginInput, RegisterInput } from '../schemas/auth.schema.js';
import { ApiError } from '../utils/api-error.js';
import { logger } from '../utils/logger.js';
import { burnPasswordVerification, hashPassword, passwordNeedsRehash, verifyPassword } from '../utils/password.js';
import { emailService } from './email.service.js';
import { tokenService, type IssuedRefreshToken } from './token.service.js';
import { verificationService } from './verification.service.js';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isEmailVerified: boolean;
}

export interface LoginResult {
  accessToken: string;
  expiresIn: number;
  user: PublicUser;
  refresh: IssuedRefreshToken;
}

export interface RefreshResult {
  accessToken: string;
  expiresIn: number;
  refresh: IssuedRefreshToken;
}

export const REGISTRATION_MESSAGE =
  'Registration received. If the email address can be used, a verification email has been sent.';

export function toPublicUser(user: UserRow): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    isEmailVerified: user.is_email_verified === 1,
  };
}

function isUniqueEmailViolation(error: unknown): boolean {
  return (
    error instanceof Error &&
    'code' in error &&
    (error as { code: string }).code === 'SQLITE_CONSTRAINT_UNIQUE' &&
    error.message.includes('users.email')
  );
}

export const authService = {
  async register(input: RegisterInput): Promise<void> {
    const passwordHash = await hashPassword(input.password);

    const existing = userRepository.findByEmail(input.email);
    if (existing) {
      logger.info({ userId: existing.id }, 'Registration attempted for existing email');
      void emailService.sendAccountExistsEmail(existing.email, existing.name);
      return;
    }

    let user: UserRow;
    try {
      user = userRepository.create({
        id: randomUUID(),
        name: input.name,
        email: input.email,
        passwordHash,
        role: ROLE.USER,
        isEmailVerified: false,
        now: Date.now(),
      });
    } catch (error) {
      if (isUniqueEmailViolation(error)) {
        return;
      }
      throw error;
    }

    logger.info({ userId: user.id }, 'User registered');
    verificationService.issueAndSendVerification(user);
  },

  async login(input: LoginInput): Promise<LoginResult> {
    const user = userRepository.findByEmail(input.email);
    if (!user) {
      await burnPasswordVerification(input.password);
      throw ApiError.unauthorized('Invalid email or password', ERROR_CODES.INVALID_CREDENTIALS);
    }

    const passwordValid = await verifyPassword(user.password_hash, input.password);
    if (!passwordValid) {
      logger.info({ userId: user.id }, 'Login failed: invalid password');
      throw ApiError.unauthorized('Invalid email or password', ERROR_CODES.INVALID_CREDENTIALS);
    }

    if (user.is_active !== 1) {
      throw ApiError.forbidden('This account has been disabled', ERROR_CODES.ACCOUNT_DISABLED);
    }

    if (user.is_email_verified !== 1) {
      throw ApiError.forbidden('Verify your email address before signing in', ERROR_CODES.EMAIL_NOT_VERIFIED);
    }

    if (passwordNeedsRehash(user.password_hash)) {
      userRepository.updatePasswordHash(user.id, await hashPassword(input.password), Date.now());
    }

    const refresh = tokenService.createSessionFamily(user.id);
    const access = await tokenService.issueAccessToken(user);
    logger.info({ userId: user.id, familyId: refresh.familyId }, 'User logged in');

    return { ...access, user: toPublicUser(user), refresh };
  },

  async refresh(refreshToken: string): Promise<RefreshResult> {
    const result = await tokenService.rotateRefreshToken(refreshToken);
    return { accessToken: result.accessToken, expiresIn: result.expiresIn, refresh: result.refresh };
  },

  logout(refreshToken: string | undefined): void {
    if (refreshToken) {
      tokenService.revokeSessionByToken(refreshToken, 'LOGOUT');
    }
  },

  logoutAll(userId: string): number {
    const revoked = tokenService.revokeAllSessionsForUser(userId, 'LOGOUT_ALL');
    logger.info({ userId, revoked }, 'All sessions revoked');
    return revoked;
  },

  getCurrentUser(userId: string): PublicUser {
    const user = userRepository.findById(userId);
    if (!user) {
      throw ApiError.unauthorized();
    }
    return toPublicUser(user);
  },
};
