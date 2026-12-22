import type { FastifyReply, FastifyRequest } from 'fastify';
import { ERROR_CODES } from '../config/constants.js';
import { requireAuthUser } from '../middlewares/authenticate.js';
import type { IngestionJobParams } from '../schemas/ingestion.schema.js';
import type { PolicyIdParams } from '../schemas/policy.schema.js';
import { ingestionService } from '../services/ingestion.service.js';
import { ApiError } from '../utils/api-error.js';
import { sendSuccess } from '../utils/api-response.js';

export const ingestionController = {
  async upload(request: FastifyRequest<{ Params: PolicyIdParams }>, reply: FastifyReply) {
    const actor = requireAuthUser(request);
    if (!request.isMultipart()) {
      throw ApiError.badRequest('Send the PDF as multipart/form-data in a field named "file"', ERROR_CODES.INVALID_FILE);
    }
    const file = await request.file();
    if (!file || file.fieldname !== 'file') {
      file?.file.resume();
      throw ApiError.badRequest('Send the PDF as multipart/form-data in a field named "file"', ERROR_CODES.INVALID_FILE);
    }
    const result = await ingestionService.uploadPolicyVersion(
      request.params.id,
      { stream: file.file, filename: file.filename, mimeType: file.mimetype, isTruncated: () => file.file.truncated },
      actor.id,
    );
    return sendSuccess(reply, result, 202, 'Policy document uploaded successfully');
  },

  async getJob(request: FastifyRequest<{ Params: IngestionJobParams }>, reply: FastifyReply) {
    return sendSuccess(reply, ingestionService.getJob(request.params.jobId));
  },

  async retryJob(request: FastifyRequest<{ Params: IngestionJobParams }>, reply: FastifyReply) {
    const actor = requireAuthUser(request);
    return sendSuccess(reply, ingestionService.retryJob(request.params.jobId, actor.id), 202);
  },
};
