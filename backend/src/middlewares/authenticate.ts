import type { FastifyReply, FastifyRequest } from 'fastify';
import type { UserRole } from '../config/constants.js';
import { ERROR_CODES } from '../config/constants.js';
import { userRepository } from '../repositories/user.repository.js';
import { ApiError } from '../utils/api-error.js';
import { verifyAccessToken } from '../utils/token.js';

export interface AuthenticatedUser {
  id: string;
  role: UserRole;
  tokenId: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: AuthenticatedUser;
  }
}

function extractBearerToken(header: string | undefined): string | null {
  if (!header) {
    return null;
  }
  const [scheme, token, ...rest] = header.trim().split(/\s+/);
  if (rest.length > 0 || !scheme || scheme.toLowerCase() !== 'bearer' || !token) {
    return null;
  }
  return token;
}

export async function authenticate(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
  const token = extractBearerToken(request.headers.authorization);
  if (!token) {
    throw ApiError.unauthorized('Access token is missing', ERROR_CODES.TOKEN_MISSING);
  }

  const verification = await verifyAccessToken(token);
  if (!verification.valid) {
    throw verification.reason === 'expired'
      ? ApiError.unauthorized('Access token has expired', ERROR_CODES.TOKEN_EXPIRED)
      : ApiError.unauthorized('Access token is invalid', ERROR_CODES.TOKEN_INVALID);
  }

  const user = userRepository.findById(verification.claims.sub);
  if (!user || user.is_active !== 1 || user.is_email_verified !== 1) {
    throw ApiError.unauthorized('Access token is invalid', ERROR_CODES.TOKEN_INVALID);
  }

  request.authUser = {
    id: user.id,
    role: user.role,
    tokenId: verification.claims.jti,
  };
}

export function requireAuthUser(request: FastifyRequest): AuthenticatedUser {
  if (!request.authUser) {
    throw ApiError.unauthorized();
  }
  return request.authUser;
}
