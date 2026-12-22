import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

process.env.DATABASE_PATH = ':memory:';
process.env.LOG_LEVEL = process.env.LOG_LEVEL ?? 'silent';
process.env.INGESTION_WORKER_ENABLED = 'false';
process.env.GROQ_API_KEY = '';

const { values } = parseArgs({ options: { out: { type: 'string' }, mode: { type: 'string' }, thresholds: { type: 'string' }, label: { type: 'string' } } });
const outDir = resolve(values.out ?? 'data/evaluations/e2e');
mkdirSync(outDir, { recursive: true });

const { runE2eEvaluation } = await import('./e2e-evaluation.js');
const { E2E_SCENARIOS, E2E_SCENARIO_PROVENANCE } = await import('./e2e-scenarios.js');
type Summary = Awaited<ReturnType<typeof runE2eEvaluation>>['overall'];

const mode = values.mode === 'off' ? 'off' : 'multi';
const parsedThresholds = values.thresholds?.split(',').map(Number);
if (parsedThresholds && (parsedThresholds.length !== 3 || parsedThresholds.some((value) => !Number.isFinite(value)))) {
  throw new Error('--thresholds expects strong,supported,keywordCoverage');
}
const thresholds = parsedThresholds ? { strongDistance: parsedThresholds[0] ?? 0, supportedDistance: parsedThresholds[1] ?? 0, minKeywordCoverage: parsedThresholds[2] ?? 0 } : undefined;
const label = values.label ?? mode;
const evaluation = await runE2eEvaluation(E2E_SCENARIOS, { mode, thresholds });

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function row(label: string, summary: Summary): string {
  return `| ${label} | ${summary.count} | ${summary.answerable} | ${pct(summary.recallAt5)} | ${pct(summary.recallAt10)} | ${summary.mrr.toFixed(3)} | ${pct(summary.precisionAt5)} | ${pct(summary.gateFalseNegativeRate)} | ${pct(summary.wrongEvidenceRate)} | ${pct(summary.evidenceCoverage)} | ${pct(summary.abstentionAccuracy)} |`;
}

const lines = [
  '# End-to-end retrieval and evidence evaluation',
  '',
  `Embedding model ${evaluation.embeddingModel}, reranker ${evaluation.rerankerModel ?? 'none'}, expansion ${evaluation.mode}, production gate ${JSON.stringify(evaluation.thresholds)}.`,
  `Provenance: ${Object.values(E2E_SCENARIO_PROVENANCE).join('. ')}.`,
  `Gate replay mismatches against the service: ${evaluation.replayMismatches.length === 0 ? 'none' : evaluation.replayMismatches.join(', ')}.`,
  '',
  '| group | n | answerable | R@5 | R@10 | MRR | P@5 | gate FN | wrong evidence | coverage | abstain acc |',
  '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  row('overall', evaluation.overall),
  ...Object.entries(evaluation.groups).map(([group, summary]) => row(group, summary)),
  '',
  `Reranked candidate list (open gate): R@5 ${pct(evaluation.rerankedOverall.recallAt5)}, R@10 ${pct(evaluation.rerankedOverall.recallAt10)}, MRR ${evaluation.rerankedOverall.mrr.toFixed(3)}, P@5 ${pct(evaluation.rerankedOverall.precisionAt5)}.`,
  `Latency: evidence pipeline median ${evaluation.latency.pipelineMedianMs.toFixed(1)} ms, p95 ${evaluation.latency.pipelineP95Ms.toFixed(1)} ms; retrieval median ${evaluation.latency.retrievalMedianMs.toFixed(1)} ms, p95 ${evaluation.latency.retrievalP95Ms.toFixed(1)} ms.`,
  '',
  '## Outcomes',
  '',
  ...Object.entries(evaluation.overall.outcomes).map(([outcome, total]) => `- ${outcome}: ${total}`),
  '',
  '## Where the relevant clause ended up',
  '',
  ...Object.entries(evaluation.overall.locations).map(([location, total]) => `- ${location}: ${total}`),
  '',
  '## Scenarios',
  '',
  '| id | outcome | location | expected | selected evidence | fused rank | gate reason | duplicates |',
  '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ...evaluation.traces.map(
    (trace) =>
      `| ${trace.id} | ${trace.outcome} | ${trace.relevantClauseLocation} | ${trace.expectedClauses.join(', ') || '-'} | ${trace.actualClauses.join(', ') || '-'} | ${trace.ranks.fused ?? '-'} | ${trace.gate.reason} | ${trace.duplicateEvidenceClauses.join(', ') || '-'} |`,
  ),
];

writeFileSync(join(outDir, `e2e-${label}.json`), JSON.stringify(evaluation, null, 2));
writeFileSync(join(outDir, `e2e-${label}.md`), `${lines.join('\n')}\n`);
console.log(lines.join('\n'));
console.log(`Results written to ${outDir}`);
