import type { FastifyError, FastifyInstance } from 'fastify';
import { ERROR_CODES, type ErrorCode } from '../config/constants.js';
import { ApiError } from '../utils/api-error.js';
import { errorBody } from '../utils/api-response.js';

function codeForStatus(statusCode: number): ErrorCode {
  switch (statusCode) {
    case 400:
      return ERROR_CODES.BAD_REQUEST;
    case 401:
      return ERROR_CODES.UNAUTHORIZED;
    case 403:
      return ERROR_CODES.FORBIDDEN;
    case 404:
      return ERROR_CODES.NOT_FOUND;
    case 409:
      return ERROR_CODES.CONFLICT;
    case 429:
      return ERROR_CODES.RATE_LIMITED;
    default:
      return ERROR_CODES.INTERNAL_ERROR;
  }
}

export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler<FastifyError | ApiError>((error, request, reply) => {
    if (error instanceof ApiError) {
      if (error.statusCode >= 500) {
        request.log.error({ err: error }, 'Request failed');
      }
      return reply.status(error.statusCode).send(
        errorBody({ code: error.code, message: error.message, details: error.details, requestId: request.id }),
      );
    }

    const statusCode = typeof error.statusCode === 'number' && error.statusCode >= 400 ? error.statusCode : 500;

    if (statusCode >= 500) {
      request.log.error({ err: error }, 'Unhandled error');
      return reply.status(500).send(
        errorBody({ code: ERROR_CODES.INTERNAL_ERROR, message: 'An unexpected error occurred', requestId: request.id }),
      );
    }

    return reply.status(statusCode).send(
      errorBody({
        code: error.validation ? ERROR_CODES.VALIDATION_ERROR : codeForStatus(statusCode),
        message: error.message,
        requestId: request.id,
      }),
    );
  });

  app.setNotFoundHandler((request, reply) => {
    return reply.status(404).send(
      errorBody({ code: ERROR_CODES.NOT_FOUND, message: `Route ${request.method} ${request.url} not found`, requestId: request.id }),
    );
  });
}
