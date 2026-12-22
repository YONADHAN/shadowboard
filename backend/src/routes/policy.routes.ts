import type { FastifyPluginAsync } from 'fastify';
import { ROLE } from '../config/constants.js';
import { ingestionController } from '../controllers/ingestion.controller.js';
import { policyController } from '../controllers/policy.controller.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { validateBody, validateParams, validateQuery } from '../middlewares/validate-request.js';
import {
  createPolicySchema,
  createPolicyVersionSchema,
  listChunksQuerySchema,
  listPoliciesQuerySchema,
  policyIdParamsSchema,
  policyVersionParamsSchema,
  updatePolicySchema,
  type CreatePolicyInput,
  type CreatePolicyVersionInput,
  type ListChunksQuery,
  type ListPoliciesQuery,
  type PolicyIdParams,
  type PolicyVersionParams,
  type UpdatePolicyInput,
} from '../schemas/policy.schema.js';

export const policyRoutes: FastifyPluginAsync = async (app) => {
  app.addHook('preHandler', authenticate);
  app.addHook('preHandler', authorize(ROLE.ADMIN));

  app.post<{ Body: CreatePolicyInput }>('/', {
    preHandler: [validateBody(createPolicySchema)],
    handler: policyController.create,
  });

  app.get<{ Querystring: ListPoliciesQuery }>('/', {
    preHandler: [validateQuery(listPoliciesQuerySchema)],
    handler: policyController.list,
  });

  app.get<{ Params: PolicyIdParams }>('/:id', {
    preHandler: [validateParams(policyIdParamsSchema)],
    handler: policyController.getById,
  });

  app.patch<{ Params: PolicyIdParams; Body: UpdatePolicyInput }>('/:id', {
    preHandler: [validateParams(policyIdParamsSchema), validateBody(updatePolicySchema)],
    handler: policyController.update,
  });

  app.delete<{ Params: PolicyIdParams }>('/:id', {
    preHandler: [validateParams(policyIdParamsSchema)],
    handler: policyController.remove,
  });

  app.post<{ Params: PolicyIdParams; Body: CreatePolicyVersionInput }>('/:id/versions', {
    preHandler: [validateParams(policyIdParamsSchema), validateBody(createPolicyVersionSchema)],
    handler: policyController.createVersion,
  });

  app.post<{ Params: PolicyIdParams }>('/:id/versions/upload', {
    preHandler: [validateParams(policyIdParamsSchema)],
    handler: ingestionController.upload,
  });

  app.get<{ Params: PolicyIdParams }>('/:id/versions', {
    preHandler: [validateParams(policyIdParamsSchema)],
    handler: policyController.listVersions,
  });

  app.get<{ Params: PolicyVersionParams }>('/:id/versions/:versionId', {
    preHandler: [validateParams(policyVersionParamsSchema)],
    handler: policyController.getVersion,
  });

  app.get<{ Params: PolicyVersionParams; Querystring: ListChunksQuery }>('/:id/versions/:versionId/chunks', {
    preHandler: [validateParams(policyVersionParamsSchema), validateQuery(listChunksQuerySchema)],
    handler: policyController.listChunks,
  });
};
