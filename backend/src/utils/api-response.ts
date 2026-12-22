import type { FastifyReply } from 'fastify';
import type { ErrorCode } from '../config/constants.js';

export interface ApiSuccessResponse<T> {
  success: true;
  message?: string;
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

export function successBody<T>(data: T, message?: string): ApiSuccessResponse<T> {
  return message === undefined ? { success: true, data } : { success: true, message, data };
}

export function errorBody(error: ApiErrorBody): ApiErrorResponse {
  return { success: false, error };
}

export function sendSuccess<T>(reply: FastifyReply, data: T, statusCode = 200, message?: string): FastifyReply {
  return reply.status(statusCode).send(successBody(data, message));
}
