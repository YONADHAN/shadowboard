import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: [
      'tests/integration/analysis.integration.test.ts',
      'tests/integration/ingestion.integration.test.ts',
      'tests/integration/policy.integration.test.ts',
      'tests/unit/chunker.test.ts',
      'tests/unit/embedder.test.ts',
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
      LOG_LEVEL: 'silent',
    },
  },
});
