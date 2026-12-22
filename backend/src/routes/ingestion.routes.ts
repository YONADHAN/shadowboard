import type { FastifyPluginAsync } from 'fastify';
import { ROLE } from '../config/constants.js';
import { ingestionController } from '../controllers/ingestion.controller.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { validateParams } from '../middlewares/validate-request.js';
import { ingestionJobParamsSchema, type IngestionJobParams } from '../schemas/ingestion.schema.js';

export const ingestionRoutes: FastifyPluginAsync = async (app) => {
  app.addHook('preHandler', authenticate);
  app.addHook('preHandler', authorize(ROLE.ADMIN));

  app.get<{ Params: IngestionJobParams }>('/:jobId', {
    preHandler: [validateParams(ingestionJobParamsSchema)],
    handler: ingestionController.getJob,
  });

  app.post<{ Params: IngestionJobParams }>('/:jobId/retry', {
    preHandler: [validateParams(ingestionJobParamsSchema)],
    handler: ingestionController.retryJob,
  });
};
