import type { FastifyReply, FastifyRequest } from 'fastify';
import { AUTH, ERROR_CODES } from '../config/constants.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/api-error.js';

const allowedOrigins = new Set(env.CORS_ORIGINS.map((origin) => new URL(origin).origin));

export async function requireCsrfProtection(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
  if (request.headers[AUTH.CSRF_HEADER] !== AUTH.CSRF_HEADER_VALUE) {
    throw ApiError.forbidden('Request rejected by CSRF protection', ERROR_CODES.CSRF_REJECTED);
  }

  const origin = request.headers.origin;
  if (origin !== undefined && !allowedOrigins.has(origin)) {
    throw ApiError.forbidden('Request rejected by CSRF protection', ERROR_CODES.CSRF_REJECTED);
  }
}
