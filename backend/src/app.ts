import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import Fastify, { type FastifyInstance } from 'fastify';
import { AUTH } from './config/constants.js';
import { env } from './config/env.js';
import { closeDatabase, openDatabase } from './database/connection.js';
import { runMigrations } from './database/init.js';
import { getEmbeddingDimensions, getEmbeddingModelName } from './intelligence/embedder.js';
import { ensureVectorIndex } from './intelligence/vector-indexer.js';
import { registerErrorHandler } from './middlewares/error-handler.js';
import { registerRateLimiter } from './middlewares/rate-limiter.js';
import { registerRequestTracer } from './middlewares/request-tracer.js';
import { authRoutes } from './routes/auth.routes.js';
import { ingestionRoutes } from './routes/ingestion.routes.js';
import { policyRoutes } from './routes/policy.routes.js';
import { analyzeRoutes } from './routes/analyze.routes.js';
import { retrievalRoutes } from './routes/retrieval.routes.js';
import { systemRoutes } from './routes/system.routes.js';
import { loggerOptions } from './utils/logger.js';
import { generateRequestId } from './utils/request-id.js';

export interface BuildAppOptions {
  databasePath?: string;
  rateLimitEnabled?: boolean;
  logger?: boolean;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const db = openDatabase(options.databasePath ?? env.DATABASE_PATH);
  runMigrations(db);
  ensureVectorIndex(getEmbeddingModelName(), getEmbeddingDimensions());

  const app = Fastify({
    logger: options.logger === false ? false : loggerOptions,
    trustProxy: env.TRUST_PROXY,
    genReqId: generateRequestId,
    bodyLimit: 1024 * 1024,
  });

  registerRequestTracer(app);
  registerErrorHandler(app);

  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cors, {
    origin: env.CORS_ORIGINS,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', AUTH.CSRF_HEADER, 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id'],
    maxAge: 600,
  });
  await app.register(cookie);
  await app.register(multipart, {
    limits: { fileSize: env.MAX_UPLOAD_SIZE_MB * 1024 * 1024, files: 1, fields: 5, parts: 6 },
  });
  await registerRateLimiter(app);

  await app.register(authRoutes, {
    prefix: '/api/auth',
    rateLimitEnabled: options.rateLimitEnabled ?? env.RATE_LIMIT_ENABLED,
  });
  await app.register(systemRoutes, { prefix: '/api/system' });
  await app.register(policyRoutes, { prefix: '/api/policies' });
  await app.register(ingestionRoutes, { prefix: '/api/ingestion' });
  await app.register(retrievalRoutes, {
    prefix: '/api/retrieval',
    rateLimitEnabled: options.rateLimitEnabled ?? env.RATE_LIMIT_ENABLED,
  });
  await app.register(analyzeRoutes, {
    prefix: '/api/analysis',
    rateLimitEnabled: options.rateLimitEnabled ?? env.RATE_LIMIT_ENABLED,
  });

  app.addHook('onClose', async () => {
    closeDatabase();
  });

  return app;
}
