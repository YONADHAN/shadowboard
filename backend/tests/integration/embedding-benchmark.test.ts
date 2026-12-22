import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { env } from '../../src/config/env.js';
import { closeDatabase, getDatabase, openDatabase } from '../../src/database/connection.js';
import { runMigrations } from '../../src/database/init.js';
import { ensureVectorIndex } from '../../src/intelligence/vector-indexer.js';
import { BENCHMARK_CASES } from '../evaluation/benchmark-dataset.js';
import { assertIsolatedDatabase, runModelBenchmark } from '../evaluation/benchmark-model-run.js';

const SUBSET = [...new Set(BENCHMARK_CASES.map((testCase) => testCase.category))].flatMap((category) =>
  BENCHMARK_CASES.filter((testCase) => testCase.category === category).slice(0, 2),
);

describe('embedding benchmark harness', () => {
  const originalPath = env.DATABASE_PATH;

  afterEach(() => {
    env.DATABASE_PATH = originalPath;
  });

  it('produces reproducible results over identical chunks and ground truth', async () => {
    const first = await runModelBenchmark({ cases: SUBSET, measurePerformance: false, calibrate: true });
    const second = await runModelBenchmark({ cases: SUBSET, measurePerformance: false, calibrate: true });
    const stripTimings = (value: typeof first) =>
      JSON.parse(JSON.stringify({ splits: value.splits, cases: value.cases, calibration: value.calibration }), (key, item: unknown) =>
        /Ms$|^latency$|^rerankLatency$/.test(key) ? undefined : item,
      ) as unknown;
    expect(first.model).toBe('hash-embedding-384');
    expect(first.chunkFingerprint).toBe(second.chunkFingerprint);
    expect(first.datasetFingerprint).toBe(second.datasetFingerprint);
    expect(first.chunkCount).toBeGreaterThan(0);
    expect(stripTimings(second)).toEqual(stripTimings(first));
  });

  it('replays the production gate exactly as the retrieval service decides it', async () => {
    const result = await runModelBenchmark({ cases: SUBSET, measurePerformance: false, calibrate: false });
    expect(result.consistency.checked).toBe(SUBSET.length * 2);
    expect(result.consistency.mismatches).toEqual([]);
  });

  it('keeps dev and test splits separate and calibrates on dev only', async () => {
    const result = await runModelBenchmark({ cases: SUBSET, measurePerformance: false, calibrate: true });
    expect(result.splits.dev.caseCount + result.splits.test.caseCount).toBe(SUBSET.length);
    expect(result.cases.filter((record) => record.split === 'dev').map((record) => record.id).sort()).toEqual(
      SUBSET.filter((testCase) => testCase.split === 'dev').map((testCase) => testCase.id).sort(),
    );
    const calibration = result.calibration;
    expect(calibration?.mode).toBe('multi');
    expect(calibration?.chosen.minKeywordCoverage).toBe(result.thresholds.minKeywordCoverage);
    const devDistances = calibration?.grid.strongValues ?? [];
    expect(devDistances.length).toBeGreaterThan(0);
    for (const metric of Object.values(result.splits.test.ranking)) {
      expect(metric.mrr).toBeGreaterThanOrEqual(0);
      expect(metric.mrr).toBeLessThanOrEqual(1);
    }
  });

  it('refuses to run against anything but an in-memory database', () => {
    env.DATABASE_PATH = './data/shadowboard.db';
    expect(() => assertIsolatedDatabase()).toThrow(/DATABASE_PATH=:memory:/);
  });

  it('leaves an existing file database and its vector index untouched', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'shadowboard-bench-'));
    const productionPath = join(directory, 'production.db');
    try {
      runMigrations(openDatabase(productionPath));
      ensureVectorIndex('production-model', 16);
      closeDatabase();
      const digest = () => createHash('sha256').update(readFileSync(productionPath)).digest('hex');
      const before = digest();
      await runModelBenchmark({ cases: SUBSET.slice(0, 3), measurePerformance: false, calibrate: false });
      expect(digest()).toBe(before);
      openDatabase(productionPath);
      expect(getDatabase().prepare('SELECT model, dimensions FROM vector_index_metadata').all()).toEqual([{ model: 'production-model', dimensions: 16 }]);
      expect(getDatabase().prepare('SELECT COUNT(*) AS count FROM policy_chunks').get()).toEqual({ count: 0 });
    } finally {
      closeDatabase();
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('builds each model index in its own database so models and dimensions never mix', () => {
    runMigrations(openDatabase(':memory:'));
    ensureVectorIndex('model-a', 384);
    expect(() => ensureVectorIndex('model-b', 384)).toThrow();
    runMigrations(openDatabase(':memory:'));
    ensureVectorIndex('model-b', 256);
    expect(getDatabase().prepare('SELECT model, dimensions FROM vector_index_metadata').all()).toEqual([{ model: 'model-b', dimensions: 256 }]);
    closeDatabase();
    expect(() => getDatabase()).toThrow(/has not been opened/);
  });
});
