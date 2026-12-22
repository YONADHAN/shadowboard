import type { FastifyPluginAsync } from 'fastify';
import { RETRIEVAL } from '../config/constants.js';
import { retrievalController } from '../controllers/retrieval.controller.js';
import { authenticate } from '../middlewares/authenticate.js';
import { createRetrievalRateLimiter } from '../middlewares/rate-limiter.js';
import { validateBody } from '../middlewares/validate-request.js';
import { retrievalSearchSchema, type RetrievalSearchInput } from '../schemas/retrieval.schema.js';

export interface RetrievalRoutesOptions {
  rateLimitEnabled: boolean;
}

export const retrievalRoutes: FastifyPluginAsync<RetrievalRoutesOptions> = async (app, options) => {
  const rateLimit = createRetrievalRateLimiter(app, options.rateLimitEnabled);

  app.post<{ Body: RetrievalSearchInput }>('/search', {
    bodyLimit: RETRIEVAL.REQUEST_BODY_LIMIT_BYTES,
    preHandler: [authenticate, ...rateLimit, validateBody(retrievalSearchSchema)],
    handler: retrievalController.search,
  });
};
