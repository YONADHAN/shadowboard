import rateLimit from '@fastify/rate-limit';
import type { FastifyInstance, FastifyReply, FastifyRequest, preHandlerAsyncHookHandler } from 'fastify';
import { RATE_LIMITS } from '../config/constants.js';
import { ApiError } from '../utils/api-error.js';

type LimitConfig = { max: number; timeWindow: string };
type KeyStrategy = 'ip' | 'account';

export interface AuthRateLimiters {
  register: preHandlerAsyncHookHandler[];
  login: preHandlerAsyncHookHandler[];
  verify: preHandlerAsyncHookHandler[];
  resend: preHandlerAsyncHookHandler[];
  refresh: preHandlerAsyncHookHandler[];
}

export async function registerRateLimiter(app: FastifyInstance): Promise<void> {
  await app.register(rateLimit, {
    global: false,
    hook: 'preHandler',
  });
}

function accountKey(request: FastifyRequest): string {
  const body = request.body as { email?: unknown } | undefined;
  const email = typeof body?.email === 'string' ? body.email : 'anonymous';
  return `${request.ip}|${email}`;
}

function limiter(app: FastifyInstance, name: string, config: LimitConfig, strategy: KeyStrategy): preHandlerAsyncHookHandler {
  const check = app.createRateLimit({
    max: config.max,
    timeWindow: config.timeWindow,
    keyGenerator: (request) => `${name}:${strategy === 'ip' ? request.ip : accountKey(request)}`,
  });
  return async function enforceRateLimit(request: FastifyRequest, reply: FastifyReply) {
    const result = await check(request);
    if (result.isAllowed || !result.isExceeded) {
      return;
    }
    reply.header('retry-after', result.ttlInSeconds);
    throw ApiError.tooManyRequests(`Too many requests. Try again in ${result.ttlInSeconds} seconds.`);
  };
}

export function createAuthRateLimiters(app: FastifyInstance, enabled: boolean): AuthRateLimiters {
  if (!enabled) {
    return { register: [], login: [], verify: [], resend: [], refresh: [] };
  }
  return {
    register: [limiter(app, 'register', RATE_LIMITS.REGISTER, 'ip')],
    login: [
      limiter(app, 'login-ip', RATE_LIMITS.LOGIN_IP, 'ip'),
      limiter(app, 'login-account', RATE_LIMITS.LOGIN_ACCOUNT, 'account'),
    ],
    verify: [
      limiter(app, 'verify-ip', RATE_LIMITS.VERIFY_IP, 'ip'),
      limiter(app, 'verify-account', RATE_LIMITS.VERIFY_ACCOUNT, 'account'),
    ],
    resend: [
      limiter(app, 'resend-ip', RATE_LIMITS.RESEND_IP, 'ip'),
      limiter(app, 'resend-account', RATE_LIMITS.RESEND_ACCOUNT, 'account'),
    ],
    refresh: [limiter(app, 'refresh', RATE_LIMITS.REFRESH, 'ip')],
  };
}

export function createRetrievalRateLimiter(app: FastifyInstance, enabled: boolean): preHandlerAsyncHookHandler[] {
  if (!enabled) {
    return [];
  }
  const check = app.createRateLimit({
    max: RATE_LIMITS.RETRIEVAL.max,
    timeWindow: RATE_LIMITS.RETRIEVAL.timeWindow,
    keyGenerator: (request) => `retrieval:${request.authUser?.id ?? request.ip}`,
  });
  return [
    async function enforceRetrievalRateLimit(request: FastifyRequest, reply: FastifyReply) {
      const result = await check(request);
      if (result.isAllowed || !result.isExceeded) {
        return;
      }
      reply.header('retry-after', result.ttlInSeconds);
      throw ApiError.tooManyRequests(`Too many searches. Try again in ${result.ttlInSeconds} seconds.`);
    },
  ];
}

export function createAnalysisRateLimiter(app: FastifyInstance, enabled: boolean): preHandlerAsyncHookHandler[] {
  if (!enabled) {
    return [];
  }
  const check = app.createRateLimit({
    max: RATE_LIMITS.ANALYSIS.max,
    timeWindow: RATE_LIMITS.ANALYSIS.timeWindow,
    keyGenerator: (request) => `analysis:${request.authUser?.id ?? request.ip}`,
  });
  return [
    async function enforceAnalysisRateLimit(request: FastifyRequest, reply: FastifyReply) {
      const result = await check(request);
      if (result.isAllowed || !result.isExceeded) {
        return;
      }
      reply.header('retry-after', result.ttlInSeconds);
      throw ApiError.tooManyRequests(`Too many analyses. Try again in ${result.ttlInSeconds} seconds.`);
    },
  ];
}
