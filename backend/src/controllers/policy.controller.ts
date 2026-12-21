import type { FastifyReply, FastifyRequest } from 'fastify';
import { requireAuthUser } from '../middlewares/authenticate.js';
import type { CreatePolicyInput, CreatePolicyVersionInput, ListPoliciesQuery, PolicyIdParams } from '../schemas/policy.schema.js';
import { policyService } from '../services/policy.service.js';
import { sendSuccess } from '../utils/api-response.js';

export const policyController = {
  async create(request: FastifyRequest<{ Body: CreatePolicyInput }>, reply: FastifyReply) {
    const actor = requireAuthUser(request);
    return sendSuccess(reply, policyService.createPolicy(request.body, actor.id), 201);
  },

  async list(request: FastifyRequest<{ Querystring: ListPoliciesQuery }>, reply: FastifyReply) {
    return sendSuccess(reply, policyService.listPolicies(request.query));
  },

  async getById(request: FastifyRequest<{ Params: PolicyIdParams }>, reply: FastifyReply) {
    return sendSuccess(reply, policyService.getPolicy(request.params.id));
  },

  async createVersion(request: FastifyRequest<{ Params: PolicyIdParams; Body: CreatePolicyVersionInput }>, reply: FastifyReply) {
    const actor = requireAuthUser(request);
    return sendSuccess(reply, policyService.createVersion(request.params.id, request.body, actor.id), 201);
  },

  async listVersions(request: FastifyRequest<{ Params: PolicyIdParams }>, reply: FastifyReply) {
    return sendSuccess(reply, policyService.listVersions(request.params.id));
  },
};
