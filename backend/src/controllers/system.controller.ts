import type { FastifyReply, FastifyRequest } from 'fastify';
import { userRepository } from '../repositories/user.repository.js';
import { sendSuccess } from '../utils/api-response.js';

export const systemController = {
  async health(_request: FastifyRequest, reply: FastifyReply) {
    return sendSuccess(reply, { status: 'ok', timestamp: new Date().toISOString() });
  },

  async adminOverview(_request: FastifyRequest, reply: FastifyReply) {
    return sendSuccess(reply, { users: userRepository.countSummary() });
  },
};
