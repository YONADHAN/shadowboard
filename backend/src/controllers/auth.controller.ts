import type { CookieSerializeOptions } from '@fastify/cookie';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AUTH, ERROR_CODES } from '../config/constants.js';
import { env } from '../config/env.js';
import { requireAuthUser } from '../middlewares/authenticate.js';
import type { LoginInput, RegisterInput } from '../schemas/auth.schema.js';
import { authService, REGISTRATION_MESSAGE } from '../services/auth.service.js';
import type { IssuedRefreshToken } from '../services/token.service.js';
import { ApiError } from '../utils/api-error.js';
import { sendSuccess } from '../utils/api-response.js';

function baseCookieOptions(): CookieSerializeOptions {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAMESITE,
    path: AUTH.REFRESH_COOKIE_PATH,
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  };
}

function setRefreshCookie(reply: FastifyReply, refresh: IssuedRefreshToken): void {
  reply.setCookie(env.REFRESH_COOKIE_NAME, refresh.refreshToken, {
    ...baseCookieOptions(),
    expires: new Date(refresh.expiresAt),
  });
}

function clearRefreshCookie(reply: FastifyReply): void {
  reply.clearCookie(env.REFRESH_COOKIE_NAME, baseCookieOptions());
}

function readRefreshCookie(request: FastifyRequest): string | undefined {
  const value = request.cookies[env.REFRESH_COOKIE_NAME];
  return value && value.length > 0 && value.length <= 512 ? value : undefined;
}

export const authController = {
  async register(request: FastifyRequest<{ Body: RegisterInput }>, reply: FastifyReply) {
    await authService.register(request.body);
    return sendSuccess(reply, { message: REGISTRATION_MESSAGE, email: request.body.email }, 202);
  },

  async login(request: FastifyRequest<{ Body: LoginInput }>, reply: FastifyReply) {
    const result = await authService.login(request.body);
    setRefreshCookie(reply, result.refresh);
    reply.header('Cache-Control', 'no-store');
    return sendSuccess(reply, {
      accessToken: result.accessToken,
      tokenType: 'Bearer',
      expiresIn: result.expiresIn,
      user: result.user,
    });
  },

  async refresh(request: FastifyRequest, reply: FastifyReply) {
    const refreshToken = readRefreshCookie(request);
    if (!refreshToken) {
      throw ApiError.unauthorized('Refresh token is missing', ERROR_CODES.REFRESH_TOKEN_MISSING);
    }
    try {
      const result = await authService.refresh(refreshToken);
      setRefreshCookie(reply, result.refresh);
      reply.header('Cache-Control', 'no-store');
      return sendSuccess(reply, { accessToken: result.accessToken, tokenType: 'Bearer', expiresIn: result.expiresIn });
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        clearRefreshCookie(reply);
      }
      throw error;
    }
  },

  async logout(request: FastifyRequest, reply: FastifyReply) {
    authService.logout(readRefreshCookie(request));
    clearRefreshCookie(reply);
    return sendSuccess(reply, { message: 'Logged out' });
  },

  async logoutAll(request: FastifyRequest, reply: FastifyReply) {
    const authUser = requireAuthUser(request);
    const revokedSessions = authService.logoutAll(authUser.id);
    clearRefreshCookie(reply);
    return sendSuccess(reply, { message: 'Logged out of all sessions', revokedSessions });
  },

  async me(request: FastifyRequest, reply: FastifyReply) {
    const authUser = requireAuthUser(request);
    return sendSuccess(reply, authService.getCurrentUser(authUser.id));
  },
};
