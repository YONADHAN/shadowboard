import { createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { errors as joseErrors, jwtVerify, SignJWT } from 'jose';
import { USER_ROLES, type UserRole } from '../config/constants.js';
import { env } from '../config/env.js';

const ACCESS_TOKEN_ALGORITHM = 'HS256';
const accessTokenKey = new TextEncoder().encode(env.JWT_ACCESS_SECRET);

export interface AccessTokenClaims {
  sub: string;
  role: UserRole;
  jti: string;
  iss: string;
  aud: string;
  iat: number;
  exp: number;
}

export interface SignedAccessToken {
  token: string;
  expiresIn: number;
  claims: AccessTokenClaims;
}

export type AccessTokenVerification =
  | { valid: true; claims: AccessTokenClaims }
  | { valid: false; reason: 'expired' | 'invalid' };

export function generateOpaqueToken(byteLength: number): string {
  return randomBytes(byteLength).toString('base64url');
}

export function generateNumericOtp(length: number): string {
  let otp = '';
  for (let index = 0; index < length; index += 1) {
    otp += randomInt(0, 10).toString();
  }
  return otp;
}

export function hashSecret(value: string): string {
  return createHmac('sha256', env.TOKEN_HASH_SECRET).update(value, 'utf8').digest('hex');
}

export function safeEqualHex(left: string, right: string): boolean {
  const a = Buffer.from(left, 'hex');
  const b = Buffer.from(right, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function signAccessToken(subject: { id: string; role: UserRole }): Promise<SignedAccessToken> {
  const issuedAt = Math.floor(Date.now() / 1000);
  const expiresAt = issuedAt + env.ACCESS_TOKEN_TTL_SECONDS;
  const jti = randomUUID();

  const token = await new SignJWT({ role: subject.role })
    .setProtectedHeader({ alg: ACCESS_TOKEN_ALGORITHM, typ: 'JWT' })
    .setSubject(subject.id)
    .setJti(jti)
    .setIssuer(env.JWT_ISSUER)
    .setAudience(env.JWT_AUDIENCE)
    .setIssuedAt(issuedAt)
    .setExpirationTime(expiresAt)
    .sign(accessTokenKey);

  return {
    token,
    expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
    claims: {
      sub: subject.id,
      role: subject.role,
      jti,
      iss: env.JWT_ISSUER,
      aud: env.JWT_AUDIENCE,
      iat: issuedAt,
      exp: expiresAt,
    },
  };
}

function isUserRole(value: unknown): value is UserRole {
  return typeof value === 'string' && (USER_ROLES as readonly string[]).includes(value);
}

export async function verifyAccessToken(token: string): Promise<AccessTokenVerification> {
  try {
    const { payload } = await jwtVerify(token, accessTokenKey, {
      algorithms: [ACCESS_TOKEN_ALGORITHM],
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
      requiredClaims: ['sub', 'jti', 'iat', 'exp'],
      typ: 'JWT',
    });

    if (typeof payload.sub !== 'string' || typeof payload.jti !== 'string' || !isUserRole(payload.role)) {
      return { valid: false, reason: 'invalid' };
    }

    return {
      valid: true,
      claims: {
        sub: payload.sub,
        role: payload.role,
        jti: payload.jti,
        iss: env.JWT_ISSUER,
        aud: env.JWT_AUDIENCE,
        iat: payload.iat as number,
        exp: payload.exp as number,
      },
    };
  } catch (error) {
    if (error instanceof joseErrors.JWTExpired) {
      return { valid: false, reason: 'expired' };
    }
    return { valid: false, reason: 'invalid' };
  }
}
