import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import Database from 'better-sqlite3';
import { EMBEDDING_MODEL_PROFILES, getEmbeddingProfile } from '../../src/intelligence/embedding-models.js';
import { formatBenchmarkReport, type BenchmarkRun, type ModelOutcome } from './benchmark-report.js';
import type { ModelRunResult } from './benchmark-model-run.js';

const { values } = parseArgs({
  options: {
    models: { type: 'string' },
    out: { type: 'string' },
    'cache-dir': { type: 'string' },
    'production-db': { type: 'string' },
  },
});

const models = values.models ? values.models.split(',').map((model) => model.trim()).filter(Boolean) : EMBEDDING_MODEL_PROFILES.map((profile) => profile.id);
const outDir = resolve(values.out ?? 'data/benchmarks/embedding');
const cacheDir = resolve(values['cache-dir'] ?? process.env.EMBEDDING_CACHE_DIR ?? 'data/models');
const productionDb = resolve(values['production-db'] ?? 'data/shadowboard.db');
mkdirSync(outDir, { recursive: true });

function fileDigest(path: string): string | null {
  if (!existsSync(path)) {
    return null;
  }
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function productionSnapshot(): Record<string, string | null> {
  return Object.fromEntries(['', '-wal', '-shm'].map((suffix) => [`${productionDb}${suffix}`, fileDigest(`${productionDb}${suffix}`)]));
}

function productionIndexSnapshot(): string | null {
  if (!existsSync(productionDb)) {
    return null;
  }
  const db = new Database(productionDb, { readonly: true, fileMustExist: true });
  try {
    const metadata = db.prepare('SELECT model, dimensions FROM vector_index_metadata').all();
    const chunks = db.prepare('SELECT embedding_model AS model, COUNT(*) AS count FROM policy_chunks GROUP BY embedding_model ORDER BY embedding_model').all();
    return JSON.stringify({ metadata, chunks });
  } finally {
    db.close();
  }
}

function directoryBytes(path: string): number {
  if (!existsSync(path)) {
    return 0;
  }
  return readdirSync(path, { withFileTypes: true }).reduce((total, entry) => {
    const full = join(path, entry.name);
    return total + (entry.isDirectory() ? directoryBytes(full) : statSync(full).size);
  }, 0);
}

const before = productionSnapshot();
const indexBefore = productionIndexSnapshot();
const outcomes: ModelOutcome[] = [];
for (const model of models) {
  const profile = getEmbeddingProfile(model);
  if (profile.dimensions === null) {
    outcomes.push({ status: 'FAILED', model, error: 'No embedding profile is registered for this model, so its dimensions and preprocessing are unknown' });
    continue;
  }
  const output = join(outDir, `${model.replace(/[^\w.-]+/g, '_')}.json`);
  console.log(`Benchmarking ${model} ...`);
  const startedAt = Date.now();
  const child = spawnSync(process.execPath, ['--import', 'tsx', 'tests/evaluation/benchmark-model-child.ts', '--output', output], {
    stdio: ['ignore', 'inherit', 'inherit'],
    env: {
      ...process.env,
      NODE_ENV: 'development',
      DATABASE_PATH: ':memory:',
      EMBEDDING_PROVIDER: 'local',
      EMBEDDING_MODEL: model,
      EMBEDDING_DIMENSIONS: String(profile.dimensions),
      EMBEDDING_CACHE_DIR: cacheDir,
      RERANKER_PROVIDER: 'local',
      QUERY_EXPANSION_MODE: 'multi',
      LOG_LEVEL: 'silent',
    },
  });
  const wallMs = Date.now() - startedAt;
  if (!existsSync(output)) {
    outcomes.push({ status: 'FAILED', model, error: `The benchmark process exited with code ${child.status ?? 'null'} without writing results` });
    continue;
  }
  const parsed = JSON.parse(readFileSync(output, 'utf8')) as ModelRunResult | { status: 'FAILED'; model: string; error: string };
  if (parsed.status === 'FAILED') {
    outcomes.push(parsed);
    continue;
  }
  outcomes.push({
    status: 'COMPLETED',
    result: parsed,
    wallMs,
    modelCacheBytes: directoryBytes(join(cacheDir, model)),
    onnxBytes: existsSync(join(cacheDir, model, 'onnx', 'model.onnx')) ? statSync(join(cacheDir, model, 'onnx', 'model.onnx')).size : null,
  });
}
const after = productionSnapshot();
const indexAfter = productionIndexSnapshot();

const completed = outcomes.flatMap((outcome) => (outcome.status === 'COMPLETED' ? [outcome.result] : []));
const run: BenchmarkRun = {
  generatedAt: new Date().toISOString(),
  command: 'npm run bench:embeddings',
  outcomes,
  sameChunks: new Set(completed.map((result) => result.chunkFingerprint)).size <= 1,
  sameDataset: new Set(completed.map((result) => result.datasetFingerprint)).size <= 1,
  productionDatabaseUnchanged: indexBefore === indexAfter,
  productionFilesByteIdentical: JSON.stringify(before) === JSON.stringify(after),
  productionIndex: indexBefore,
};
writeFileSync(join(outDir, 'summary.json'), JSON.stringify(run, null, 2));
const report = formatBenchmarkReport(run);
writeFileSync(join(outDir, 'report.md'), report);
console.log(report);
console.log(`Results written to ${outDir}`);
if (outcomes.some((outcome) => outcome.status === 'FAILED') || !run.sameChunks || !run.sameDataset || !run.productionDatabaseUnchanged) {
  process.exitCode = 1;
}
