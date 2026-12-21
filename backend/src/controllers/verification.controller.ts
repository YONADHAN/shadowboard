import type { FastifyReply, FastifyRequest } from 'fastify';
import type { ResendVerificationInput, VerifyEmailInput } from '../schemas/auth.schema.js';
import { RESEND_VERIFICATION_MESSAGE, verificationService } from '../services/verification.service.js';
import { sendSuccess } from '../utils/api-response.js';

export const verificationController = {
  async verifyEmail(request: FastifyRequest<{ Body: VerifyEmailInput }>, reply: FastifyReply) {
    const body = request.body;
    if ('token' in body) {
      verificationService.verifyWithToken(body.token);
    } else {
      verificationService.verifyWithOtp(body.email, body.otp);
    }
    return sendSuccess(reply, { message: 'Email verified. You can now sign in.', verified: true });
  },

  async resendVerification(request: FastifyRequest<{ Body: ResendVerificationInput }>, reply: FastifyReply) {
    verificationService.resendVerification(request.body.email);
    return sendSuccess(reply, { message: RESEND_VERIFICATION_MESSAGE }, 202);
  },
};
