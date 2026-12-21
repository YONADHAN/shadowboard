import type { FastifyPluginAsync } from 'fastify';
import { ROLE } from '../config/constants.js';
import { systemController } from '../controllers/system.controller.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';

export const systemRoutes: FastifyPluginAsync = async (app) => {
  app.get('/health', systemController.health);

  app.get('/admin/overview', {
    preHandler: [authenticate, authorize(ROLE.ADMIN)],
    handler: systemController.adminOverview,
  });
};
