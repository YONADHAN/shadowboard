import type { FastifyReply } from 'fastify';
import type { ErrorCode } from '../config/constants.js';

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
}

export interface ApiErrorBody {
  code: ErrorCode;
  message: string;
  details?: unknown;
  requestId?: string;
}

export interface ApiErrorResponse {
  success: false;
  error: ApiErrorBody;
}

export function successBody<T>(data: T): ApiSuccessResponse<T> {
  return { success: true, data };
}

export function errorBody(error: ApiErrorBody): ApiErrorResponse {
  return { success: false, error };
}

export function sendSuccess<T>(reply: FastifyReply, data: T, statusCode = 200): FastifyReply {
  return reply.status(statusCode).send(successBody(data));
}
