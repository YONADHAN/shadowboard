import type { FastifyPluginAsync } from 'fastify';
import { ANALYSIS } from '../config/constants.js';
import { analyzeController } from '../controllers/analyze.controller.js';
import { authenticate } from '../middlewares/authenticate.js';
import { createAnalysisRateLimiter } from '../middlewares/rate-limiter.js';
import { validateBody, validateParams, validateQuery } from '../middlewares/validate-request.js';
import {
  analysisIdParamsSchema,
  createAnalysisSchema,
  listAnalysesQuerySchema,
  type AnalysisIdParams,
  type CreateAnalysisInput,
  type ListAnalysesQuery,
} from '../schemas/analysis.schema.js';

export interface AnalyzeRoutesOptions {
  rateLimitEnabled: boolean;
}

export const analyzeRoutes: FastifyPluginAsync<AnalyzeRoutesOptions> = async (app, options) => {
  const rateLimit = createAnalysisRateLimiter(app, options.rateLimitEnabled);

  app.post<{ Body: CreateAnalysisInput }>('/', {
    bodyLimit: ANALYSIS.REQUEST_BODY_LIMIT_BYTES,
    preHandler: [authenticate, ...rateLimit, validateBody(createAnalysisSchema)],
    handler: analyzeController.create,
  });

  app.get<{ Querystring: ListAnalysesQuery }>('/', {
    preHandler: [authenticate, validateQuery(listAnalysesQuerySchema)],
    handler: analyzeController.list,
  });

  app.get<{ Params: AnalysisIdParams }>('/:id', {
    preHandler: [authenticate, validateParams(analysisIdParamsSchema)],
    handler: analyzeController.get,
  });
};
