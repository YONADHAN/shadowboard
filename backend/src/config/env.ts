import { existsSync } from 'node:fs';
import { z } from 'zod';

if (process.env.NODE_ENV !== 'test' && existsSync('.env')) {
  process.loadEnvFile('.env');
}

const booleanString = z
  .enum(['true', 'false', '1', '0'])
  .transform((value) => value === 'true' || value === '1');

const csv = z
  .string()
  .transform((value) =>
    value
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0),
  );

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().default('0.0.0.0'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    TRUST_PROXY: booleanString.default(false),

    DATABASE_PATH: z.string().min(1).default('./data/shadowboard.db'),

    APP_URL: z.url(),
    CORS_ORIGINS: csv.pipe(z.array(z.url()).min(1)),

    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
    JWT_ISSUER: z.string().min(1).default('shadowboard-api'),
    JWT_AUDIENCE: z.string().min(1).default('shadowboard-web'),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
    TOKEN_HASH_SECRET: z.string().min(32, 'TOKEN_HASH_SECRET must be at least 32 characters'),

    REFRESH_COOKIE_NAME: z.string().min(1).default('sb_refresh'),
    COOKIE_SECURE: booleanString.optional(),
    COOKIE_SAMESITE: z.enum(['strict', 'lax', 'none']).default('strict'),
    COOKIE_DOMAIN: z.string().min(1).optional(),

    EMAIL_VERIFICATION_TTL_MINUTES: z.coerce.number().int().min(5).max(10080).default(1440),
    OTP_TTL_MINUTES: z.coerce.number().int().min(1).max(60).default(10),
    OTP_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(5),
    OTP_RESEND_COOLDOWN_SECONDS: z.coerce.number().int().min(0).max(3600).default(60),

    EMAIL_TRANSPORT: z.enum(['smtp', 'memory']).default('smtp'),
    EMAIL_FROM: z.string().min(1).default('ShadowBoard <no-reply@shadowboard.local>'),
    SMTP_HOST: z.string().min(1).default('localhost'),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
    SMTP_SECURE: booleanString.default(false),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),

    RATE_LIMIT_ENABLED: booleanString.default(true),

    STORAGE_DIR: z.string().min(1).default('./data/storage'),
    MAX_UPLOAD_SIZE_MB: z.coerce.number().int().min(1).max(100).default(20),

    EMBEDDING_PROVIDER: z.enum(['local', 'hash']).default('local'),
    EMBEDDING_MODEL: z.string().min(1).default('Xenova/all-MiniLM-L6-v2'),
    EMBEDDING_DIMENSIONS: z.coerce.number().int().min(8).max(4096).default(384),
    EMBEDDING_CACHE_DIR: z.string().min(1).default('./data/models'),
    EMBEDDING_BATCH_SIZE: z.coerce.number().int().min(1).max(256).default(16),

    INGESTION_WORKER_ENABLED: booleanString.default(true),
    INGESTION_POLL_INTERVAL_MS: z.coerce.number().int().min(100).max(60000).default(2000),
    INGESTION_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
    INGESTION_RETRY_DELAY_SECONDS: z.coerce.number().int().min(0).max(3600).default(30),
    INGESTION_LEASE_SECONDS: z.coerce.number().int().min(30).max(86400).default(600),

    RETRIEVAL_STRONG_DISTANCE: z.coerce.number().min(0).max(2).default(0.55),
    RETRIEVAL_SUPPORTED_DISTANCE: z.coerce.number().min(0).max(2).default(0.65),
    RETRIEVAL_MIN_KEYWORD_COVERAGE: z.coerce.number().min(0).max(1).default(0.5),

    RERANKER_PROVIDER: z.enum(['local', 'none']).default('local'),
    RERANKER_MODEL: z.string().min(1).default('Xenova/ms-marco-MiniLM-L-6-v2'),
    QUERY_EXPANSION_MODE: z.enum(['off', 'expanded', 'multi']).default('multi'),

    GROQ_API_KEY: z.preprocess((value) => (typeof value === 'string' && value.trim() === '' ? undefined : value), z.string().trim().min(1).optional()),
    GROQ_MODEL: z.string().trim().min(1).default('llama-3.3-70b-versatile'),
    LLM_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(30000),
    LLM_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
    LLM_MAX_TOKENS: z.coerce.number().int().min(256).max(8192).default(1500),
    LLM_TEMPERATURE: z.coerce.number().min(0).max(1).default(0.1),
  })
  .transform((raw) => ({
    ...raw,
    COOKIE_SECURE: raw.COOKIE_SECURE ?? raw.NODE_ENV === 'production',
  }))
  .superRefine((value, ctx) => {
    if (value.RETRIEVAL_STRONG_DISTANCE > value.RETRIEVAL_SUPPORTED_DISTANCE) {
      ctx.addIssue({
        code: 'custom',
        path: ['RETRIEVAL_STRONG_DISTANCE'],
        message: 'RETRIEVAL_STRONG_DISTANCE must not be greater than RETRIEVAL_SUPPORTED_DISTANCE',
      });
    }
    if (value.COOKIE_SAMESITE === 'none' && !value.COOKIE_SECURE) {
      ctx.addIssue({
        code: 'custom',
        path: ['COOKIE_SAMESITE'],
        message: 'COOKIE_SAMESITE=none requires COOKIE_SECURE=true',
      });
    }
    if (value.NODE_ENV === 'production') {
      if (!value.COOKIE_SECURE) {
        ctx.addIssue({ code: 'custom', path: ['COOKIE_SECURE'], message: 'COOKIE_SECURE must be true in production' });
      }
      if (value.EMAIL_TRANSPORT === 'memory') {
        ctx.addIssue({ code: 'custom', path: ['EMAIL_TRANSPORT'], message: 'EMAIL_TRANSPORT=memory is not allowed in production' });
      }
      if (value.JWT_ACCESS_SECRET === value.TOKEN_HASH_SECRET) {
        ctx.addIssue({ code: 'custom', path: ['TOKEN_HASH_SECRET'], message: 'TOKEN_HASH_SECRET must differ from JWT_ACCESS_SECRET' });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

function withoutBlankValues(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(source).filter(([, value]) => value !== undefined && value.trim() !== ''));
}

function loadEnv(source: NodeJS.ProcessEnv): Env {
  const parsed = envSchema.safeParse(withoutBlankValues(source));
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  return parsed.data;
}

export const env: Env = loadEnv(process.env);

export const isProduction = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
