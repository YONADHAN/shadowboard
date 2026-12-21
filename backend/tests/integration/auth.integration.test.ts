import type { FastifyInstance } from 'fastify';
import { SignJWT } from 'jose';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { env } from '../../src/config/env.js';
import { emailService } from '../../src/services/email.service.js';
import {
  createTestApp,
  createVerifiedAdmin,
  CSRF_HEADERS,
  db,
  DEFAULT_PASSWORD,
  emailsTo,
  extractOtp,
  extractVerificationToken,
  lastEmailTo,
  login,
  loginOk,
  refresh,
  refreshCookieFrom,
  register,
  registerAndVerify,
} from '../helpers/test-app.js';

let app: FastifyInstance;

beforeEach(async () => {
  app = await createTestApp();
});

afterEach(async () => {
  await app.close();
});

function userByEmail(email: string) {
  return db().prepare('SELECT * FROM users WHERE email = ?').get(email) as
    | { id: string; role: string; is_email_verified: number; is_active: number; password_hash: string }
    | undefined;
}

function sessionsFor(userId: string) {
  return db().prepare('SELECT * FROM refresh_sessions WHERE user_id = ? ORDER BY rowid').all(userId) as Array<{
    id: string;
    family_id: string;
    revoked_at: number | null;
    revoked_reason: string | null;
    replaced_by_session_id: string | null;
    token_hash: string;
  }>;
}

describe('POST /api/auth/register', () => {
  it('creates an unverified USER with a hashed password and sends a verification email', async () => {
    const response = await register(app, '  John@Example.com ');

    expect(response.statusCode).toBe(202);
    expect(response.json()).toMatchObject({ success: true, data: { email: 'john@example.com' } });
    expect(refreshCookieFrom(response)).toBeUndefined();
    expect(response.json().data.accessToken).toBeUndefined();

    const user = userByEmail('john@example.com');
    expect(user).toBeDefined();
    expect(user?.role).toBe('USER');
    expect(user?.is_email_verified).toBe(0);
    expect(user?.password_hash).toMatch(/^\$argon2id\$/);
    expect(user?.password_hash).not.toContain(DEFAULT_PASSWORD);

    const message = lastEmailTo('john@example.com');
    expect(extractVerificationToken(message.text)).toHaveLength(43);
    expect(extractOtp(message.text)).toMatch(/^\d{6}$/);

    const verification = db().prepare('SELECT * FROM email_verifications WHERE user_id = ?').get(user?.id) as {
      token_hash: string;
    };
    expect(verification.token_hash).not.toBe(extractVerificationToken(message.text));
    const otp = db().prepare('SELECT * FROM otp_challenges WHERE user_id = ?').get(user?.id) as { otp_hash: string };
    expect(otp.otp_hash).not.toBe(extractOtp(message.text));
  });

  it('returns the same generic response for a duplicate email without creating a second account', async () => {
    const first = await register(app, 'dup@example.com');
    const second = await register(app, 'DUP@example.com', 'AnotherPassword456', 'Someone Else');

    expect(second.statusCode).toBe(first.statusCode);
    expect(second.json().data.message).toBe(first.json().data.message);
    const count = db().prepare('SELECT COUNT(*) AS count FROM users WHERE email = ?').get('dup@example.com') as {
      count: number;
    };
    expect(count.count).toBe(1);
    expect(lastEmailTo('dup@example.com').subject).toMatch(/registration attempt/i);
  });

  it('rejects an invalid email', async () => {
    const response = await register(app, 'not-an-email');
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ success: false, error: { code: 'VALIDATION_ERROR' } });
    expect(response.json().error.details[0].field).toBe('email');
  });

  it.each([
    ['too short', 'Short1A'],
    ['no uppercase', 'alllowercase123'],
    ['no lowercase', 'ALLUPPERCASE123'],
    ['no digit', 'NoDigitsInThisOne'],
  ])('rejects a weak password (%s)', async (_label, password) => {
    const response = await register(app, 'weak@example.com', password);
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
    expect(userByEmail('weak@example.com')).toBeUndefined();
  });

  it('does not allow a user to register as ADMIN', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { name: 'Mallory', email: 'mallory@example.com', password: DEFAULT_PASSWORD, role: 'ADMIN' },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
    expect(userByEmail('mallory@example.com')).toBeUndefined();
  });
});

describe('POST /api/auth/verify-email', () => {
  it('verifies an email with a valid token', async () => {
    await register(app, 'token@example.com');
    const token = extractVerificationToken(lastEmailTo('token@example.com').text);

    const response = await app.inject({ method: 'POST', url: '/api/auth/verify-email', payload: { token } });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ success: true, data: { verified: true } });
    expect(userByEmail('token@example.com')?.is_email_verified).toBe(1);
    const otp = db().prepare('SELECT invalidated_at FROM otp_challenges').get() as { invalidated_at: number | null };
    expect(otp.invalidated_at).not.toBeNull();
  });

  it('verifies an email with a valid OTP', async () => {
    await register(app, 'otp@example.com');
    const otp = extractOtp(lastEmailTo('otp@example.com').text);

    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/verify-email',
      payload: { email: 'OTP@example.com', otp },
    });

    expect(response.statusCode).toBe(200);
    expect(userByEmail('otp@example.com')?.is_email_verified).toBe(1);
  });

  it('rejects an expired verification token', async () => {
    await register(app, 'expired@example.com');
    const token = extractVerificationToken(lastEmailTo('expired@example.com').text);
    db().prepare('UPDATE email_verifications SET expires_at = ?').run(Date.now() - 1000);

    const response = await app.inject({ method: 'POST', url: '/api/auth/verify-email', payload: { token } });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VERIFICATION_TOKEN_EXPIRED');
    expect(userByEmail('expired@example.com')?.is_email_verified).toBe(0);
  });

  it('rejects a reused verification token', async () => {
    await register(app, 'reuse@example.com');
    const token = extractVerificationToken(lastEmailTo('reuse@example.com').text);

    const first = await app.inject({ method: 'POST', url: '/api/auth/verify-email', payload: { token } });
    const second = await app.inject({ method: 'POST', url: '/api/auth/verify-email', payload: { token } });

    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(400);
    expect(second.json().error.code).toBe('VERIFICATION_TOKEN_USED');
  });

  it('consumes a token exactly once under concurrent verification attempts', async () => {
    await register(app, 'race@example.com');
    const token = extractVerificationToken(lastEmailTo('race@example.com').text);

    const responses = await Promise.all(
      Array.from({ length: 5 }, () => app.inject({ method: 'POST', url: '/api/auth/verify-email', payload: { token } })),
    );

    expect(responses.filter((response) => response.statusCode === 200)).toHaveLength(1);
    expect(responses.filter((response) => response.statusCode === 400)).toHaveLength(4);
  });

  it('rejects a token that was superseded by a resend', async () => {
    await register(app, 'superseded@example.com');
    const oldToken = extractVerificationToken(lastEmailTo('superseded@example.com').text);
    db().prepare('UPDATE otp_challenges SET created_at = created_at - 3600000').run();

    await app.inject({ method: 'POST', url: '/api/auth/resend-verification', payload: { email: 'superseded@example.com' } });
    const newToken = extractVerificationToken(lastEmailTo('superseded@example.com').text);
    expect(newToken).not.toBe(oldToken);

    const stale = await app.inject({ method: 'POST', url: '/api/auth/verify-email', payload: { token: oldToken } });
    expect(stale.statusCode).toBe(400);
    expect(stale.json().error.code).toBe('INVALID_VERIFICATION_TOKEN');

    const fresh = await app.inject({ method: 'POST', url: '/api/auth/verify-email', payload: { token: newToken } });
    expect(fresh.statusCode).toBe(200);
  });

  it('rejects an invalid OTP and records the attempt', async () => {
    await register(app, 'badotp@example.com');
    const otp = extractOtp(lastEmailTo('badotp@example.com').text);
    const wrong = otp === '000000' ? '111111' : '000000';

    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/verify-email',
      payload: { email: 'badotp@example.com', otp: wrong },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('INVALID_OTP');
    const challenge = db().prepare('SELECT attempts FROM otp_challenges').get() as { attempts: number };
    expect(challenge.attempts).toBe(1);
  });

  it('rejects an expired OTP', async () => {
    await register(app, 'oldotp@example.com');
    const otp = extractOtp(lastEmailTo('oldotp@example.com').text);
    db().prepare('UPDATE otp_challenges SET expires_at = ?').run(Date.now() - 1000);

    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/verify-email',
      payload: { email: 'oldotp@example.com', otp },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('INVALID_OTP');
    expect(userByEmail('oldotp@example.com')?.is_email_verified).toBe(0);
  });

  it('locks the OTP after the maximum number of attempts, even for the correct code', async () => {
    await register(app, 'locked@example.com');
    const otp = extractOtp(lastEmailTo('locked@example.com').text);
    const wrong = otp === '000000' ? '111111' : '000000';

    for (let attempt = 0; attempt < env.OTP_MAX_ATTEMPTS; attempt += 1) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/auth/verify-email',
        payload: { email: 'locked@example.com', otp: wrong },
      });
      expect(response.statusCode).toBe(400);
    }

    const correct = await app.inject({
      method: 'POST',
      url: '/api/auth/verify-email',
      payload: { email: 'locked@example.com', otp },
    });
    expect(correct.statusCode).toBe(400);
    expect(correct.json().error.code).toBe('INVALID_OTP');
    expect(userByEmail('locked@example.com')?.is_email_verified).toBe(0);
    const challenge = db().prepare('SELECT attempts FROM otp_challenges').get() as { attempts: number };
    expect(challenge.attempts).toBe(env.OTP_MAX_ATTEMPTS);
  });

  it('prevents OTP reuse after a successful verification', async () => {
    await register(app, 'otpreuse@example.com');
    const otp = extractOtp(lastEmailTo('otpreuse@example.com').text);
    const payload = { email: 'otpreuse@example.com', otp };

    const first = await app.inject({ method: 'POST', url: '/api/auth/verify-email', payload });
    const second = await app.inject({ method: 'POST', url: '/api/auth/verify-email', payload });

    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(400);
  });

  it('returns the same OTP error for an unknown email', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/verify-email',
      payload: { email: 'ghost@example.com', otp: '123456' },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('INVALID_OTP');
  });
});

describe('POST /api/auth/resend-verification', () => {
  it('enforces the resend cooldown without revealing it', async () => {
    await register(app, 'cooldown@example.com');
    expect(emailsTo('cooldown@example.com')).toHaveLength(1);

    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/resend-verification',
      payload: { email: 'cooldown@example.com' },
    });

    expect(response.statusCode).toBe(202);
    expect(emailsTo('cooldown@example.com')).toHaveLength(1);
  });

  it('issues a new OTP after the cooldown and invalidates the previous one', async () => {
    await register(app, 'resend@example.com');
    const oldOtp = extractOtp(lastEmailTo('resend@example.com').text);
    db().prepare('UPDATE otp_challenges SET created_at = created_at - 3600000').run();

    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/resend-verification',
      payload: { email: 'resend@example.com' },
    });
    expect(response.statusCode).toBe(202);
    expect(emailsTo('resend@example.com')).toHaveLength(2);

    const challenges = db()
      .prepare('SELECT invalidated_at FROM otp_challenges ORDER BY rowid')
      .all() as Array<{ invalidated_at: number | null }>;
    expect(challenges[0]?.invalidated_at).not.toBeNull();
    expect(challenges[1]?.invalidated_at).toBeNull();

    const newOtp = extractOtp(lastEmailTo('resend@example.com').text);
    if (oldOtp !== newOtp) {
      const stale = await app.inject({
        method: 'POST',
        url: '/api/auth/verify-email',
        payload: { email: 'resend@example.com', otp: oldOtp },
      });
      expect(stale.statusCode).toBe(400);
    }
    const fresh = await app.inject({
      method: 'POST',
      url: '/api/auth/verify-email',
      payload: { email: 'resend@example.com', otp: newOtp },
    });
    expect(fresh.statusCode).toBe(200);
  });

  it('returns an identical response for unknown and verified emails', async () => {
    await registerAndVerify(app, 'done@example.com');
    const before = emailService.getOutbox().length;

    const unknown = await app.inject({
      method: 'POST',
      url: '/api/auth/resend-verification',
      payload: { email: 'nobody@example.com' },
    });
    const verified = await app.inject({
      method: 'POST',
      url: '/api/auth/resend-verification',
      payload: { email: 'done@example.com' },
    });

    expect(unknown.statusCode).toBe(202);
    expect(verified.statusCode).toBe(202);
    expect(unknown.json()).toEqual(verified.json());
    expect(emailService.getOutbox().length).toBe(before);
  });
});

describe('POST /api/auth/login', () => {
  it('returns an access token and sets a hardened refresh cookie for correct credentials', async () => {
    const { userId } = await registerAndVerify(app, 'login@example.com');

    const response = await login(app, 'LOGIN@example.com');

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body).toMatchObject({
      success: true,
      data: {
        tokenType: 'Bearer',
        expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
        user: { id: userId, email: 'login@example.com', role: 'USER', isEmailVerified: true },
      },
    });
    expect(body.data.user.passwordHash).toBeUndefined();

    const [, payloadSegment] = body.data.accessToken.split('.');
    const claims = JSON.parse(Buffer.from(payloadSegment, 'base64url').toString('utf8'));
    expect(Object.keys(claims).sort()).toEqual(['aud', 'exp', 'iat', 'iss', 'jti', 'role', 'sub']);
    expect(claims).toMatchObject({ sub: userId, role: 'USER', iss: env.JWT_ISSUER, aud: env.JWT_AUDIENCE });
    expect(claims.exp - claims.iat).toBe(env.ACCESS_TOKEN_TTL_SECONDS);

    const cookie = response.cookies.find((entry) => entry.name === env.REFRESH_COOKIE_NAME);
    expect(cookie).toBeDefined();
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.path).toBe('/api/auth');
    expect(cookie?.sameSite).toBe('Strict');
    expect(cookie?.expires).toBeInstanceOf(Date);

    const sessions = sessionsFor(userId);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.token_hash).not.toBe(cookie?.value);
  });

  it('rejects an incorrect password with a generic error', async () => {
    await registerAndVerify(app, 'wrongpw@example.com');

    const wrong = await login(app, 'wrongpw@example.com', 'WrongPassword999');
    const unknown = await login(app, 'unknown@example.com', 'WrongPassword999');

    expect(wrong.statusCode).toBe(401);
    expect(unknown.statusCode).toBe(401);
    expect(wrong.json().error).toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(wrong.json().error.message).toBe(unknown.json().error.message);
    expect(refreshCookieFrom(wrong)).toBeUndefined();
  });

  it('rejects an unverified email', async () => {
    await register(app, 'unverified@example.com');

    const response = await login(app, 'unverified@example.com');

    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('EMAIL_NOT_VERIFIED');
    expect(refreshCookieFrom(response)).toBeUndefined();
  });

  it('rejects an inactive account', async () => {
    const { userId } = await registerAndVerify(app, 'inactive@example.com');
    db().prepare('UPDATE users SET is_active = 0 WHERE id = ?').run(userId);

    const response = await login(app, 'inactive@example.com');

    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('ACCOUNT_DISABLED');
    expect(sessionsFor(userId)).toHaveLength(0);
  });
});

describe('POST /api/auth/refresh', () => {
  it('rotates the refresh token and issues a new access token', async () => {
    const { userId } = await registerAndVerify(app, 'rotate@example.com');
    const { refreshToken } = await loginOk(app, 'rotate@example.com');

    const response = await refresh(app, refreshToken);

    expect(response.statusCode).toBe(200);
    expect(response.json().data.accessToken).toEqual(expect.any(String));
    const newToken = refreshCookieFrom(response);
    expect(newToken).toBeDefined();
    expect(newToken).not.toBe(refreshToken);

    const sessions = sessionsFor(userId);
    expect(sessions).toHaveLength(2);
    expect(sessions[0]).toMatchObject({ revoked_reason: 'ROTATED', replaced_by_session_id: sessions[1]?.id });
    expect(sessions[1]?.revoked_at).toBeNull();
    expect(sessions[1]?.family_id).toBe(sessions[0]?.family_id);

    const next = await refresh(app, newToken);
    expect(next.statusCode).toBe(200);
  });

  it('rejects a missing refresh cookie', async () => {
    const response = await refresh(app, undefined);
    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('REFRESH_TOKEN_MISSING');
  });

  it('rejects an unknown refresh token', async () => {
    const response = await refresh(app, 'not-a-real-token-value-at-all');
    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('REFRESH_TOKEN_INVALID');
  });

  it('rejects an expired refresh token', async () => {
    const { userId } = await registerAndVerify(app, 'refreshexp@example.com');
    const { refreshToken } = await loginOk(app, 'refreshexp@example.com');
    db().prepare('UPDATE refresh_sessions SET expires_at = ? WHERE user_id = ?').run(Date.now() - 1000, userId);

    const response = await refresh(app, refreshToken);

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('REFRESH_TOKEN_EXPIRED');
    const cleared = response.cookies.find((entry) => entry.name === env.REFRESH_COOKIE_NAME);
    expect(cleared?.value).toBe('');
  });

  it('rejects a revoked refresh token', async () => {
    await registerAndVerify(app, 'revoked@example.com');
    const { refreshToken } = await loginOk(app, 'revoked@example.com');
    await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: CSRF_HEADERS,
      cookies: { [env.REFRESH_COOKIE_NAME]: refreshToken },
    });

    const response = await refresh(app, refreshToken);

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('REFRESH_TOKEN_REVOKED');
  });

  it('detects reuse of a rotated token and revokes the entire family', async () => {
    const { userId } = await registerAndVerify(app, 'reuse-refresh@example.com');
    const { refreshToken: original } = await loginOk(app, 'reuse-refresh@example.com');

    const rotated = await refresh(app, original);
    const descendant = refreshCookieFrom(rotated);
    expect(rotated.statusCode).toBe(200);

    const replay = await refresh(app, original);
    expect(replay.statusCode).toBe(401);
    expect(replay.json().error.code).toBe('REFRESH_TOKEN_REUSED');

    const sessions = sessionsFor(userId);
    expect(sessions.every((session) => session.revoked_at !== null)).toBe(true);
    expect(sessions.find((session) => session.id !== sessions[0]?.id)?.revoked_reason).toBe('REUSE_DETECTED');

    const afterRevocation = await refresh(app, descendant);
    expect(afterRevocation.statusCode).toBe(401);
  });

  it('only revokes the compromised family, not other sessions of the same user', async () => {
    const { userId } = await registerAndVerify(app, 'families@example.com');
    const deviceA = await loginOk(app, 'families@example.com');
    const deviceB = await loginOk(app, 'families@example.com');

    await refresh(app, deviceA.refreshToken);
    await refresh(app, deviceA.refreshToken);

    const deviceBRefresh = await refresh(app, deviceB.refreshToken);
    expect(deviceBRefresh.statusCode).toBe(200);
    const families = new Set(sessionsFor(userId).map((session) => session.family_id));
    expect(families.size).toBe(2);
  });

  it('never rotates one token into two valid descendants under concurrent requests', async () => {
    const { userId } = await registerAndVerify(app, 'concurrent@example.com');
    const { refreshToken } = await loginOk(app, 'concurrent@example.com');

    const responses = await Promise.all(Array.from({ length: 5 }, () => refresh(app, refreshToken)));

    const successes = responses.filter((response) => response.statusCode === 200);
    expect(successes).toHaveLength(1);
    expect(responses.filter((response) => response.statusCode === 401)).toHaveLength(4);

    const sessions = sessionsFor(userId);
    const replacements = sessions.filter((session) => session.id !== sessions[0]?.id);
    expect(replacements).toHaveLength(1);
    const active = sessions.filter((session) => session.revoked_at === null);
    expect(active.length).toBeLessThanOrEqual(1);
  });

  it('requires the CSRF header', async () => {
    await registerAndVerify(app, 'csrf@example.com');
    const { refreshToken } = await loginOk(app, 'csrf@example.com');

    const missingHeader = await refresh(app, refreshToken, { origin: 'http://localhost:5173' });
    const foreignOrigin = await refresh(app, refreshToken, { ...CSRF_HEADERS, origin: 'https://evil.example' });

    expect(missingHeader.statusCode).toBe(403);
    expect(missingHeader.json().error.code).toBe('CSRF_REJECTED');
    expect(foreignOrigin.statusCode).toBe(403);
  });

  it('revokes the session family when the account has been disabled', async () => {
    const { userId } = await registerAndVerify(app, 'disabled-later@example.com');
    const { refreshToken } = await loginOk(app, 'disabled-later@example.com');
    db().prepare('UPDATE users SET is_active = 0 WHERE id = ?').run(userId);

    const response = await refresh(app, refreshToken);

    expect(response.statusCode).toBe(401);
    expect(sessionsFor(userId)[0]?.revoked_reason).toBe('ACCOUNT_INACTIVE');
  });
});

describe('Authorization', () => {
  it('rejects a request without an access token', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/auth/me' });
    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('TOKEN_MISSING');
  });

  it('rejects an invalid access token', async () => {
    const malformed = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: 'Bearer not.a.jwt' },
    });
    expect(malformed.statusCode).toBe(401);
    expect(malformed.json().error.code).toBe('TOKEN_INVALID');

    await registerAndVerify(app, 'forged@example.com');
    const { accessToken } = await loginOk(app, 'forged@example.com');
    const [header, payload] = accessToken.split('.');
    const forgedPayload = Buffer.from(
      JSON.stringify({ ...JSON.parse(Buffer.from(payload as string, 'base64url').toString()), role: 'ADMIN' }),
    ).toString('base64url');
    const forged = await app.inject({
      method: 'GET',
      url: '/api/system/admin/overview',
      headers: { authorization: `Bearer ${header}.${forgedPayload}.${accessToken.split('.')[2]}` },
    });
    expect(forged.statusCode).toBe(401);

    const wrongSecret = await new SignJWT({ role: 'ADMIN' })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject('someone')
      .setJti('jti')
      .setIssuer(env.JWT_ISSUER)
      .setAudience(env.JWT_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode('a-completely-different-secret-value-123456'));
    const wrongSecretResponse = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: `Bearer ${wrongSecret}` },
    });
    expect(wrongSecretResponse.statusCode).toBe(401);
  });

  it('rejects an expired access token', async () => {
    const { userId } = await registerAndVerify(app, 'expiredjwt@example.com');
    const past = Math.floor(Date.now() / 1000) - 3600;
    const expired = await new SignJWT({ role: 'USER' })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(userId)
      .setJti('expired-jti')
      .setIssuer(env.JWT_ISSUER)
      .setAudience(env.JWT_AUDIENCE)
      .setIssuedAt(past - 900)
      .setExpirationTime(past)
      .sign(new TextEncoder().encode(env.JWT_ACCESS_SECRET));

    const response = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: `Bearer ${expired}` },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('TOKEN_EXPIRED');
  });

  it('forbids a USER from accessing an ADMIN endpoint', async () => {
    await registerAndVerify(app, 'plainuser@example.com');
    const { accessToken } = await loginOk(app, 'plainuser@example.com');

    const response = await app.inject({
      method: 'GET',
      url: '/api/system/admin/overview',
      headers: { authorization: `Bearer ${accessToken}` },
    });

    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('FORBIDDEN');
  });

  it('allows an ADMIN to access an ADMIN endpoint', async () => {
    await createVerifiedAdmin(app, 'admin@example.com');
    const { accessToken } = await loginOk(app, 'admin@example.com');

    const response = await app.inject({
      method: 'GET',
      url: '/api/system/admin/overview',
      headers: { authorization: `Bearer ${accessToken}` },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.users).toMatchObject({ total: 1, admins: 1 });
  });

  it('applies role changes immediately rather than trusting stale token claims', async () => {
    const { userId } = await createVerifiedAdmin(app, 'demoted@example.com');
    const { accessToken } = await loginOk(app, 'demoted@example.com');
    db().prepare("UPDATE users SET role = 'USER' WHERE id = ?").run(userId);

    const response = await app.inject({
      method: 'GET',
      url: '/api/system/admin/overview',
      headers: { authorization: `Bearer ${accessToken}` },
    });

    expect(response.statusCode).toBe(403);
  });

  it('returns the current user from GET /api/auth/me', async () => {
    const { userId } = await registerAndVerify(app, 'me@example.com');
    const { accessToken } = await loginOk(app, 'me@example.com');

    const response = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: `Bearer ${accessToken}` },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      success: true,
      data: { id: userId, name: 'Test User', email: 'me@example.com', role: 'USER', isEmailVerified: true },
    });
  });
});

describe('Logout', () => {
  it('revokes the current session and clears the cookie', async () => {
    const { userId } = await registerAndVerify(app, 'logout@example.com');
    const { refreshToken } = await loginOk(app, 'logout@example.com');

    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: CSRF_HEADERS,
      cookies: { [env.REFRESH_COOKIE_NAME]: refreshToken },
    });

    expect(response.statusCode).toBe(200);
    const cleared = response.cookies.find((entry) => entry.name === env.REFRESH_COOKIE_NAME);
    expect(cleared?.value).toBe('');
    expect(sessionsFor(userId)[0]?.revoked_reason).toBe('LOGOUT');
  });

  it('cannot refresh with a session revoked by logout', async () => {
    await registerAndVerify(app, 'logout-refresh@example.com');
    const { refreshToken } = await loginOk(app, 'logout-refresh@example.com');
    await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: CSRF_HEADERS,
      cookies: { [env.REFRESH_COOKIE_NAME]: refreshToken },
    });

    const response = await refresh(app, refreshToken);
    expect(response.statusCode).toBe(401);
  });

  it('succeeds idempotently without a cookie', async () => {
    const response = await app.inject({ method: 'POST', url: '/api/auth/logout', headers: CSRF_HEADERS });
    expect(response.statusCode).toBe(200);
  });

  it('revokes every session of the user with logout-all', async () => {
    const { userId } = await registerAndVerify(app, 'everywhere@example.com');
    const deviceA = await loginOk(app, 'everywhere@example.com');
    const deviceB = await loginOk(app, 'everywhere@example.com');
    await registerAndVerify(app, 'bystander@example.com');
    const bystander = await loginOk(app, 'bystander@example.com');

    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/logout-all',
      headers: { authorization: `Bearer ${deviceA.accessToken}` },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.revokedSessions).toBe(2);
    expect(sessionsFor(userId).every((session) => session.revoked_reason === 'LOGOUT_ALL')).toBe(true);
    expect((await refresh(app, deviceA.refreshToken)).statusCode).toBe(401);
    expect((await refresh(app, deviceB.refreshToken)).statusCode).toBe(401);
    expect((await refresh(app, bystander.refreshToken)).statusCode).toBe(200);
  });

  it('requires authentication for logout-all', async () => {
    const response = await app.inject({ method: 'POST', url: '/api/auth/logout-all' });
    expect(response.statusCode).toBe(401);
  });
});

describe('Rate limiting', () => {
  let limitedApp: FastifyInstance;

  beforeEach(async () => {
    await app.close();
    limitedApp = await createTestApp({ rateLimitEnabled: true });
    app = limitedApp;
  });

  it('throttles repeated login attempts against one account', async () => {
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 7; attempt += 1) {
      const response = await login(limitedApp, 'target@example.com', 'WrongPassword999');
      statuses.push(response.statusCode);
    }

    expect(statuses.slice(0, 5).every((status) => status === 401)).toBe(true);
    expect(statuses.slice(5)).toEqual([429, 429]);
    const limited = await login(limitedApp, 'target@example.com', 'WrongPassword999');
    expect(limited.json()).toMatchObject({ success: false, error: { code: 'RATE_LIMITED' } });
  });
});
