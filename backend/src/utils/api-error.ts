import { ERROR_CODES, type ErrorCode } from '../config/constants.js';

export class ApiError extends Error {
  readonly statusCode: number;
  readonly code: ErrorCode;
  readonly details?: unknown;

  constructor(statusCode: number, code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }

  static badRequest(message: string, code: ErrorCode = ERROR_CODES.BAD_REQUEST, details?: unknown): ApiError {
    return new ApiError(400, code, message, details);
  }

  static validation(details: unknown, message = 'Request validation failed'): ApiError {
    return new ApiError(400, ERROR_CODES.VALIDATION_ERROR, message, details);
  }

  static unauthorized(message = 'Authentication required', code: ErrorCode = ERROR_CODES.UNAUTHORIZED): ApiError {
    return new ApiError(401, code, message);
  }

  static forbidden(message = 'You do not have permission to perform this action', code: ErrorCode = ERROR_CODES.FORBIDDEN): ApiError {
    return new ApiError(403, code, message);
  }

  static notFound(message = 'Resource not found'): ApiError {
    return new ApiError(404, ERROR_CODES.NOT_FOUND, message);
  }

  static conflict(message: string): ApiError {
    return new ApiError(409, ERROR_CODES.CONFLICT, message);
  }

  static tooManyRequests(message = 'Too many requests, please try again later'): ApiError {
    return new ApiError(429, ERROR_CODES.RATE_LIMITED, message);
  }

  static internal(message = 'An unexpected error occurred'): ApiError {
    return new ApiError(500, ERROR_CODES.INTERNAL_ERROR, message);
  }
}
