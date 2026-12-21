import type { FastifyPluginAsync } from 'fastify';
import { ROLE } from '../config/constants.js';
import { policyController } from '../controllers/policy.controller.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { validateBody, validateParams, validateQuery } from '../middlewares/validate-request.js';
import {
  createPolicySchema,
  createPolicyVersionSchema,
  listPoliciesQuerySchema,
  policyIdParamsSchema,
  type CreatePolicyInput,
  type CreatePolicyVersionInput,
  type ListPoliciesQuery,
  type PolicyIdParams,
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

  app.post<{ Params: PolicyIdParams; Body: CreatePolicyVersionInput }>('/:id/versions', {
    preHandler: [validateParams(policyIdParamsSchema), validateBody(createPolicyVersionSchema)],
    handler: policyController.createVersion,
  });

  app.get<{ Params: PolicyIdParams }>('/:id/versions', {
    preHandler: [validateParams(policyIdParamsSchema)],
    handler: policyController.listVersions,
  });
};
