import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: [
      'tests/integration/analysis.integration.test.ts',
      'tests/unit/output-validator.test.ts',
      'tests/unit/relevance-gate.test.ts',
      'tests/unit/retriever.test.ts',
    ],
    environment: 'node',
    testTimeout: 20000,
    hookTimeout: 20000,
    fileParallelism: false,
    env: {
      NODE_ENV: 'test',
      DATABASE_PATH: ':memory:',
      APP_URL: 'http://localhost:5173',
      CORS_ORIGINS: 'http://localhost:5173',
      JWT_ACCESS_SECRET: 'test-access-secret-test-access-secret-0123456789',
      TOKEN_HASH_SECRET: 'test-hash-secret-test-hash-secret-0123456789abcd',
      EMAIL_TRANSPORT: 'memory',
      RATE_LIMIT_ENABLED: 'false',
      EMBEDDING_PROVIDER: 'hash',
      INGESTION_WORKER_ENABLED: 'false',
      INGESTION_RETRY_DELAY_SECONDS: '0',
      MAX_UPLOAD_SIZE_MB: '1',
      STORAGE_DIR: join(tmpdir(), 'shadowboard-test-storage'),
      LOG_LEVEL: 'silent',
    },
  },
});
