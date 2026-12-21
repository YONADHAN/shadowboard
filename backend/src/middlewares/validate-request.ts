import type { FastifyReply, FastifyRequest, preHandlerAsyncHookHandler } from 'fastify';
import type { ZodType } from 'zod';
import { ApiError } from '../utils/api-error.js';

type RequestPart = 'body' | 'query' | 'params';

function formatIssues(issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>) {
  return issues.map((issue) => ({
    field: issue.path.map(String).join('.') || undefined,
    message: issue.message,
  }));
}

function validate(part: RequestPart, schema: ZodType): preHandlerAsyncHookHandler {
  return async function validateRequestPart(request: FastifyRequest, _reply: FastifyReply) {
    const result = schema.safeParse(request[part] ?? {});
    if (!result.success) {
      throw ApiError.validation(formatIssues(result.error.issues));
    }
    (request as unknown as Record<RequestPart, unknown>)[part] = result.data;
  };
}

export function validateBody(schema: ZodType): preHandlerAsyncHookHandler {
  return validate('body', schema);
}

export function validateQuery(schema: ZodType): preHandlerAsyncHookHandler {
  return validate('query', schema);
}

export function validateParams(schema: ZodType): preHandlerAsyncHookHandler {
  return validate('params', schema);
}
