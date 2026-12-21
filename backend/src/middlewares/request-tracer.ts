import type { FastifyInstance } from 'fastify';
import { REQUEST_ID_HEADER } from '../utils/request-id.js';

export function registerRequestTracer(app: FastifyInstance): void {
  app.addHook('onRequest', async (request, reply) => {
    reply.header(REQUEST_ID_HEADER, request.id);
  });
}
