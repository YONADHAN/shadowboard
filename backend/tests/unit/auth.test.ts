import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { env } from '../../src/config/env.js';
import { closeDatabase, getDatabase, openDatabase } from '../../src/database/connection.js';
import { runMigrations } from '../../src/database/init.js';
import { userRepository } from '../../src/repositories/user.repository.js';
import { loginSchema, normalizeEmail, registerSchema, verifyEmailSchema } from '../../src/schemas/auth.schema.js';
import { otpService } from '../../src/services/otp.service.js';
import { tokenService } from '../../src/services/token.service.js';
import { hashPassword, verifyPassword } from '../../src/utils/password.js';
import {
  generateNumericOtp,
  generateOpaqueToken,
  hashSecret,
  safeEqualHex,
  signAccessToken,
  verifyAccessToken,
} from '../../src/utils/token.js';

function seedUser(overrides: Partial<{ verified: boolean; active: boolean }> = {}) {
  const user = userRepository.create({
    id: randomUUID(),
    name: 'Unit User',
    email: `${randomUUID()}@example.com`,
    passwordHash: 'not-used',
    role: 'USER',
    isEmailVerified: overrides.verified ?? true,
    now: Date.now(),
  });
  if (overrides.active === false) {
    userRepository.setActive(user.id, false, Date.now());
  }
  return user;
}

beforeEach(() => {
  runMigrations(openDatabase(':memory:'));
});

afterAll(() => {
  closeDatabase();
});

describe('token utilities', () => {
  it('generates unique, URL-safe opaque tokens of the requested entropy', () => {
    const tokens = new Set(Array.from({ length: 100 }, () => generateOpaqueToken(32)));
    expect(tokens.size).toBe(100);
    for (const token of tokens) {
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    }
  });

  it('generates numeric OTPs of fixed length, preserving leading zeros', () => {
    for (let index = 0; index < 200; index += 1) {
      expect(generateNumericOtp(6)).toMatch(/^\d{6}$/);
    }
  });

  it('hashes secrets deterministically with a keyed HMAC', () => {
    expect(hashSecret('value')).toBe(hashSecret('value'));
    expect(hashSecret('value')).not.toBe(hashSecret('value2'));
    expect(hashSecret('value')).toMatch(/^[a-f0-9]{64}$/);
  });

  it('compares hex digests in constant time and handles length mismatch', () => {
    const digest = hashSecret('a');
    expect(safeEqualHex(digest, digest)).toBe(true);
    expect(safeEqualHex(digest, hashSecret('b'))).toBe(false);
    expect(safeEqualHex(digest, 'abcd')).toBe(false);
  });
});

describe('access JWT', () => {
  it('signs a token with only the required claims and verifies it', async () => {
    const signed = await signAccessToken({ id: 'user-1', role: 'ADMIN' });
    const result = await verifyAccessToken(signed.token);

    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.claims).toMatchObject({ sub: 'user-1', role: 'ADMIN', iss: env.JWT_ISSUER, aud: env.JWT_AUDIENCE });
      expect(result.claims.exp - result.claims.iat).toBe(env.ACCESS_TOKEN_TTL_SECONDS);
    }
    expect(signed.expiresIn).toBe(env.ACCESS_TOKEN_TTL_SECONDS);
  });

  it('rejects tampered tokens and the "none" algorithm', async () => {
    const signed = await signAccessToken({ id: 'user-1', role: 'USER' });
    const [header, payload, signature] = signed.token.split('.') as [string, string, string];
    const tampered = `${header}.${payload.slice(0, -2)}xx.${signature}`;
    expect(await verifyAccessToken(tampered)).toEqual({ valid: false, reason: 'invalid' });

    const noneHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    expect(await verifyAccessToken(`${noneHeader}.${payload}.`)).toEqual({ valid: false, reason: 'invalid' });
  });
});

describe('password hashing', () => {
  it('uses Argon2id and verifies correctly', async () => {
    const hash = await hashPassword('StrongPassword123');
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(await verifyPassword(hash, 'StrongPassword123')).toBe(true);
    expect(await verifyPassword(hash, 'strongpassword123')).toBe(false);
    expect(await verifyPassword('garbage', 'StrongPassword123')).toBe(false);
  });
});

describe('request schemas', () => {
  it('normalizes email addresses', () => {
    expect(normalizeEmail('  John.Doe@Example.COM ')).toBe('john.doe@example.com');
    expect(loginSchema.parse({ email: ' A@B.co ', password: 'x' }).email).toBe('a@b.co');
  });

  it('rejects unknown fields such as role on registration', () => {
    const result = registerSchema.safeParse({
      name: 'Eve',
      email: 'eve@example.com',
      password: 'StrongPassword123',
      role: 'ADMIN',
    });
    expect(result.success).toBe(false);
  });

  it('enforces the password policy', () => {
    const base = { name: 'Eve', email: 'eve@example.com' };
    expect(registerSchema.safeParse({ ...base, password: 'StrongPassword123' }).success).toBe(true);
    expect(registerSchema.safeParse({ ...base, password: 'short1A' }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, password: 'A1' + 'a'.repeat(200) }).success).toBe(false);
  });

  it('accepts either a token or an email/OTP pair for verification', () => {
    expect(verifyEmailSchema.safeParse({ token: 'a'.repeat(43) }).success).toBe(true);
    expect(verifyEmailSchema.safeParse({ email: 'a@b.co', otp: '012345' }).success).toBe(true);
    expect(verifyEmailSchema.safeParse({ email: 'a@b.co', otp: '12345' }).success).toBe(false);
    expect(verifyEmailSchema.safeParse({ email: 'a@b.co', otp: '12a456' }).success).toBe(false);
    expect(verifyEmailSchema.safeParse({}).success).toBe(false);
  });
});

describe('otpService', () => {
  it('stores only a hash and verifies the correct code once', () => {
    const user = seedUser({ verified: false });
    const { otp } = otpService.issueChallenge(user.id, 'EMAIL_VERIFICATION');

    const row = getDatabase().prepare('SELECT otp_hash FROM otp_challenges').get() as { otp_hash: string };
    expect(row.otp_hash).not.toContain(otp);

    expect(otpService.verifyChallenge(user.id, 'EMAIL_VERIFICATION', otp).status).toBe('verified');
    expect(otpService.verifyChallenge(user.id, 'EMAIL_VERIFICATION', otp).status).toBe('not_found');
  });

  it('keeps purposes isolated', () => {
    const user = seedUser();
    const { otp } = otpService.issueChallenge(user.id, 'PASSWORD_RESET');
    expect(otpService.verifyChallenge(user.id, 'EMAIL_VERIFICATION', otp).status).toBe('not_found');
    expect(otpService.verifyChallenge(user.id, 'PASSWORD_RESET', otp).status).toBe('verified');
  });

  it('rejects expired challenges', () => {
    const user = seedUser({ verified: false });
    const issuedAt = Date.now() - (env.OTP_TTL_MINUTES * 60 * 1000 + 1);
    const { otp } = otpService.issueChallenge(user.id, 'EMAIL_VERIFICATION', issuedAt);
    expect(otpService.verifyChallenge(user.id, 'EMAIL_VERIFICATION', otp).status).toBe('expired');
  });

  it('limits verification attempts', () => {
    const user = seedUser({ verified: false });
    const { otp } = otpService.issueChallenge(user.id, 'EMAIL_VERIFICATION');
    const wrong = otp === '999999' ? '000000' : '999999';

    for (let attempt = 0; attempt < env.OTP_MAX_ATTEMPTS; attempt += 1) {
      expect(otpService.verifyChallenge(user.id, 'EMAIL_VERIFICATION', wrong).status).toBe('invalid');
    }
    expect(otpService.verifyChallenge(user.id, 'EMAIL_VERIFICATION', otp).status).toBe('attempts_exceeded');
  });

  it('invalidates the previous challenge when a new one is issued', () => {
    const user = seedUser({ verified: false });
    const first = otpService.issueChallenge(user.id, 'EMAIL_VERIFICATION', Date.now() - 1000);
    const second = otpService.issueChallenge(user.id, 'EMAIL_VERIFICATION');

    const rows = getDatabase()
      .prepare('SELECT id, invalidated_at FROM otp_challenges ORDER BY rowid')
      .all() as Array<{ id: string; invalidated_at: number | null }>;
    expect(rows.find((row) => row.id === first.challengeId)?.invalidated_at).not.toBeNull();
    expect(rows.find((row) => row.id === second.challengeId)?.invalidated_at).toBeNull();

    if (first.otp !== second.otp) {
      expect(otpService.verifyChallenge(user.id, 'EMAIL_VERIFICATION', first.otp).status).toBe('invalid');
    }
    expect(otpService.verifyChallenge(user.id, 'EMAIL_VERIFICATION', second.otp).status).toBe('verified');
  });

  it('reports the resend cooldown', () => {
    const user = seedUser({ verified: false });
    expect(otpService.getResendCooldownRemainingMs(user.id, 'EMAIL_VERIFICATION')).toBe(0);

    const now = Date.now();
    otpService.issueChallenge(user.id, 'EMAIL_VERIFICATION', now);
    const remaining = otpService.getResendCooldownRemainingMs(user.id, 'EMAIL_VERIFICATION', now + 1000);
    expect(remaining).toBe(env.OTP_RESEND_COOLDOWN_SECONDS * 1000 - 1000);
    expect(
      otpService.getResendCooldownRemainingMs(user.id, 'EMAIL_VERIFICATION', now + env.OTP_RESEND_COOLDOWN_SECONDS * 1000),
    ).toBe(0);
  });
});

describe('tokenService', () => {
  it('rotates within the same family and links the replacement', async () => {
    const user = seedUser();
    const issued = tokenService.createSessionFamily(user.id);

    const rotated = await tokenService.rotateRefreshToken(issued.refreshToken);

    expect(rotated.refresh.familyId).toBe(issued.familyId);
    expect(rotated.refresh.refreshToken).not.toBe(issued.refreshToken);
    const old = getDatabase().prepare('SELECT * FROM refresh_sessions WHERE id = ?').get(issued.sessionId) as {
      replaced_by_session_id: string;
      revoked_reason: string;
    };
    expect(old).toMatchObject({ replaced_by_session_id: rotated.refresh.sessionId, revoked_reason: 'ROTATED' });
  });

  it('revokes the whole family on reuse', async () => {
    const user = seedUser();
    const issued = tokenService.createSessionFamily(user.id);
    const rotated = await tokenService.rotateRefreshToken(issued.refreshToken);

    await expect(tokenService.rotateRefreshToken(issued.refreshToken)).rejects.toMatchObject({
      code: 'REFRESH_TOKEN_REUSED',
    });
    await expect(tokenService.rotateRefreshToken(rotated.refresh.refreshToken)).rejects.toMatchObject({
      code: 'REFRESH_TOKEN_REVOKED',
    });
  });

  it('revokes all sessions of a user', () => {
    const user = seedUser();
    tokenService.createSessionFamily(user.id);
    tokenService.createSessionFamily(user.id);

    expect(tokenService.revokeAllSessionsForUser(user.id, 'LOGOUT_ALL')).toBe(2);
    expect(tokenService.revokeAllSessionsForUser(user.id, 'LOGOUT_ALL')).toBe(0);
  });
});
