import type { FastifyReply, FastifyRequest } from 'fastify';
import { requireAuthUser } from '../middlewares/authenticate.js';
import type { RetrievalSearchInput } from '../schemas/retrieval.schema.js';
import { retrievalService } from '../services/retrieval.service.js';
import { sendSuccess } from '../utils/api-response.js';

export const retrievalController = {
  async search(request: FastifyRequest<{ Body: RetrievalSearchInput }>, reply: FastifyReply) {
    requireAuthUser(request);
    const result = await retrievalService.search(request.body.query, { limit: request.body.limit, requestId: request.id });
    return sendSuccess(reply, result);
  },
};
