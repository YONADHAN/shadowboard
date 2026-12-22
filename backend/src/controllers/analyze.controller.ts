import type { FastifyReply, FastifyRequest } from 'fastify';
import { requireAuthUser } from '../middlewares/authenticate.js';
import type { AnalysisIdParams, CreateAnalysisInput, ListAnalysesQuery } from '../schemas/analysis.schema.js';
import { analysisService } from '../services/analysis.service.js';
import { sendSuccess } from '../utils/api-response.js';

export const analyzeController = {
  async create(request: FastifyRequest<{ Body: CreateAnalysisInput }>, reply: FastifyReply) {
    const user = requireAuthUser(request);
    const analysis = await analysisService.create(request.body.query, { userId: user.id, requestId: request.id });
    return sendSuccess(reply, analysis, 201);
  },

  async get(request: FastifyRequest<{ Params: AnalysisIdParams }>, reply: FastifyReply) {
    const user = requireAuthUser(request);
    return sendSuccess(reply, analysisService.getForUser(request.params.id, user.id));
  },

  async list(request: FastifyRequest<{ Querystring: ListAnalysesQuery }>, reply: FastifyReply) {
    const user = requireAuthUser(request);
    return sendSuccess(reply, analysisService.listForUser(user.id, request.query));
  },
};
