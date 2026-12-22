import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { output: { type: 'string' } } });
const output = values.output;
if (!output) {
  throw new Error('--output is required');
}

process.env.DATABASE_PATH = ':memory:';
process.env.LOG_LEVEL = 'silent';
process.env.INGESTION_WORKER_ENABLED = 'false';
process.env.GROQ_API_KEY = '';

const requestedModel = process.env.EMBEDDING_MODEL ?? '';

try {
  const { runModelBenchmark } = await import('./benchmark-model-run.js');
  const { BENCHMARK_CASES } = await import('./benchmark-dataset.js');
  const result = await runModelBenchmark({ cases: BENCHMARK_CASES, measurePerformance: true, calibrate: true });
  if (result.model !== requestedModel) {
    throw new Error(`Benchmark ran with ${result.model} instead of the requested ${requestedModel}`);
  }
  writeFileSync(output, JSON.stringify(result, null, 2));
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  writeFileSync(output, JSON.stringify({ status: 'FAILED', model: requestedModel, error: message }, null, 2));
  process.exitCode = 1;
}
