import type { FastifyPluginAsync } from 'fastify';
import { authController } from '../controllers/auth.controller.js';
import { verificationController } from '../controllers/verification.controller.js';
import { authenticate } from '../middlewares/authenticate.js';
import { requireCsrfProtection } from '../middlewares/csrf-protection.js';
import { createAuthRateLimiters } from '../middlewares/rate-limiter.js';
import { validateBody } from '../middlewares/validate-request.js';
import {
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  verifyEmailSchema,
  type LoginInput,
  type RegisterInput,
  type ResendVerificationInput,
  type VerifyEmailInput,
} from '../schemas/auth.schema.js';

export interface AuthRoutesOptions {
  rateLimitEnabled: boolean;
}

export const authRoutes: FastifyPluginAsync<AuthRoutesOptions> = async (app, options) => {
  const limits = createAuthRateLimiters(app, options.rateLimitEnabled);

  app.post<{ Body: RegisterInput }>('/register', {
    preHandler: [validateBody(registerSchema), ...limits.register],
    handler: authController.register,
  });

  app.post<{ Body: VerifyEmailInput }>('/verify-email', {
    preHandler: [validateBody(verifyEmailSchema), ...limits.verify],
    handler: verificationController.verifyEmail,
  });

  app.post<{ Body: ResendVerificationInput }>('/resend-verification', {
    preHandler: [validateBody(resendVerificationSchema), ...limits.resend],
    handler: verificationController.resendVerification,
  });

  app.post<{ Body: LoginInput }>('/login', {
    preHandler: [validateBody(loginSchema), ...limits.login],
    handler: authController.login,
  });

  app.post('/refresh', {
    preHandler: [requireCsrfProtection, ...limits.refresh],
    handler: authController.refresh,
  });

  app.post('/logout', {
    preHandler: [requireCsrfProtection],
    handler: authController.logout,
  });

  app.post('/logout-all', {
    preHandler: [authenticate],
    handler: authController.logoutAll,
  });

  app.get('/me', {
    preHandler: [authenticate],
    handler: authController.me,
  });
};
