import type { FastifyReply, FastifyRequest, preHandlerAsyncHookHandler } from 'fastify';
import type { UserRole } from '../config/constants.js';
import { ApiError } from '../utils/api-error.js';

export function authorize(...allowedRoles: [UserRole, ...UserRole[]]): preHandlerAsyncHookHandler {
  const allowed = new Set<UserRole>(allowedRoles);
  return async function authorizeRole(request: FastifyRequest, _reply: FastifyReply) {
    if (!request.authUser) {
      throw ApiError.unauthorized();
    }
    if (!allowed.has(request.authUser.role)) {
      throw ApiError.forbidden();
    }
  };
}
