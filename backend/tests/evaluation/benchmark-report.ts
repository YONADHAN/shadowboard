import { BENCHMARK_CASES, type BenchmarkCategory, type BenchmarkSplit } from './benchmark-dataset.js';
import { BENCHMARK_MODES, type ModelRunResult, type RankingKey } from './benchmark-model-run.js';
import type { GateSummary, RankingSummary } from './benchmark-metrics.js';

export type ModelOutcome =
  | { status: 'COMPLETED'; result: ModelRunResult; wallMs: number; modelCacheBytes: number; onnxBytes: number | null }
  | { status: 'FAILED'; model: string; error: string };

export interface BenchmarkRun {
  generatedAt: string;
  command: string;
  outcomes: ModelOutcome[];
  sameChunks: boolean;
  sameDataset: boolean;
  productionDatabaseUnchanged: boolean;
  productionFilesByteIdentical: boolean;
  productionIndex: string | null;
}

const SPLITS: BenchmarkSplit[] = ['test', 'dev'];
const CATEGORIES: BenchmarkCategory[] = [
  'question',
  'incident',
  'plain-language',
  'paraphrased',
  'short',
  'ambiguous',
  'multi-sentence',
  'distracting-detail',
  'multi-policy',
  'no-policy',
  'off-topic',
  'insufficient',
];

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function num(value: number | null | undefined, digits = 3): string {
  return value === null || value === undefined ? '-' : value.toFixed(digits);
}

function table(headers: string[], rows: string[][]): string {
  return [`| ${headers.join(' | ')} |`, `| ${headers.map(() => '---').join(' | ')} |`, ...rows.map((row) => `| ${row.join(' | ')} |`)].join('\n');
}

function shortName(model: string): string {
  return model.replace(/^Xenova\//, '');
}

function rankingCells(summary: RankingSummary): string[] {
  return [pct(summary.recallAt1), pct(summary.recallAt3), pct(summary.recallAt5), pct(summary.recallAt10), num(summary.mrr)];
}

function categoryMrr(result: ModelRunResult, split: BenchmarkSplit, key: RankingKey, category: BenchmarkCategory): string {
  return num(result.splits[split].rankingByCategory[key][category]?.mrr);
}

function gateCells(gate: GateSummary): string[] {
  return [
    pct(gate.preGateCandidateRecall),
    pct(gate.postGateEvidenceRecall),
    pct(gate.gateFalseNegativeRate),
    pct(gate.offTopicFalsePositiveRate),
    pct(gate.abstentionAccuracy),
    pct(gate.wrongEvidenceRate),
    pct(gate.evidenceCoverage),
  ];
}

function datasetSection(): string {
  const rows = CATEGORIES.map((category) => {
    const items = BENCHMARK_CASES.filter((testCase) => testCase.category === category);
    return [category, String(items.filter((item) => item.split === 'dev').length), String(items.filter((item) => item.split === 'test').length), items[0]?.expected ?? '-'];
  });
  const total = BENCHMARK_CASES.length;
  const dev = BENCHMARK_CASES.filter((testCase) => testCase.split === 'dev').length;
  return [`## Dataset\n\n${total} queries (${dev} dev, ${total - dev} test).\n`, table(['category', 'dev', 'test', 'expected'], rows)].join('\n');
}

export function formatBenchmarkReport(run: BenchmarkRun): string {
  const completed = run.outcomes.flatMap((outcome) => (outcome.status === 'COMPLETED' ? [outcome] : []));
  const failed = run.outcomes.flatMap((outcome) => (outcome.status === 'FAILED' ? [outcome] : []));
  const sections: string[] = [`# Embedding benchmark\n\nGenerated ${run.generatedAt} with \`${run.command}\`.`];
  sections.push(
    [
      '## Integrity checks',
      `- identical chunks across models: ${run.sameChunks ? 'yes' : 'NO'}`,
      `- identical dataset across models: ${run.sameDataset ? 'yes' : 'NO'}`,
      `- production vector index metadata and chunk models unchanged: ${run.productionDatabaseUnchanged ? 'yes' : 'NO'} (${run.productionIndex ?? 'no production database found'})`,
      `- production database files byte-identical: ${run.productionFilesByteIdentical ? 'yes' : 'no (a running dev server may write to them)'}`,
      ...completed.map(
        (outcome) =>
          `- ${shortName(outcome.result.model)}: ${outcome.result.chunkCount} chunks, gate replay consistency ${outcome.result.consistency.checked - outcome.result.consistency.mismatches.length}/${outcome.result.consistency.checked}${outcome.result.consistency.mismatches.length > 0 ? ` (mismatches: ${outcome.result.consistency.mismatches.join(', ')})` : ''}`,
      ),
      ...failed.map((outcome) => `- ${outcome.model}: FAILED - ${outcome.error}`),
    ].join('\n'),
  );
  sections.push(datasetSection());
  if (completed.length === 0) {
    return sections.join('\n\n');
  }
  const first = completed[0]?.result;
  sections.push(
    `## Models\n\n${table(
      ['model', 'dims', 'pooling', 'query prefix', 'passage prefix', 'license', 'onnx fp32 bytes', 'cache bytes'],
      completed.map((outcome) => [
        outcome.result.model,
        String(outcome.result.dimensions),
        outcome.result.profile.pooling,
        JSON.stringify(outcome.result.profile.queryPrefix),
        JSON.stringify(outcome.result.profile.passagePrefix),
        outcome.result.profile.license ?? '-',
        String(outcome.onnxBytes ?? '-'),
        String(outcome.modelCacheBytes),
      ]),
    )}\nProduction gate thresholds (unchanged for the primary comparison): ${JSON.stringify(first?.thresholds)}. Reranker: ${first?.rerankerModel ?? 'none'}.`,
  );

  for (const split of SPLITS) {
    const label = split === 'test' ? 'held-out test split' : 'dev split';
    const embeddingRows = completed.flatMap((outcome) =>
      (['vector-off', 'vector-multi'] as RankingKey[]).map((key) => [
        shortName(outcome.result.model),
        key,
        ...rankingCells(outcome.result.splits[split].ranking[key]),
        num(outcome.result.splits[split].rankingNarrative[key].mrr),
        categoryMrr(outcome.result, split, key, 'plain-language'),
        categoryMrr(outcome.result, split, key, 'paraphrased'),
        categoryMrr(outcome.result, split, key, 'ambiguous'),
      ]),
    );
    sections.push(
      `## Vector-only retrieval (${label})\n\n${table(
        ['model', 'config', 'R@1', 'R@3', 'R@5', 'R@10', 'MRR', 'narrative MRR', 'plain MRR', 'paraphrase MRR', 'ambiguous MRR'],
        embeddingRows,
      )}`,
    );
    const rankingRows: string[][] = [];
    if (first) {
      for (const key of ['bm25-off', 'bm25-multi'] as RankingKey[]) {
        rankingRows.push(['BM25 (model independent)', key, ...rankingCells(first.splits[split].ranking[key])]);
      }
    }
    for (const outcome of completed) {
      for (const key of ['vector-off', 'vector-multi', 'hybrid-off', 'hybrid-multi'] as RankingKey[]) {
        rankingRows.push([shortName(outcome.result.model), key, ...rankingCells(outcome.result.splits[split].ranking[key])]);
      }
    }
    sections.push(`## Candidate ranking before the gate (${label})\n\n${table(['model', 'config', 'R@1', 'R@3', 'R@5', 'R@10', 'MRR'], rankingRows)}`);
    const gateRows = completed.flatMap((outcome) =>
      BENCHMARK_MODES.map((mode) => {
        const gate = outcome.result.splits[split].gate[mode];
        const ranking = outcome.result.splits[split].ranking[`hybrid-${mode}` as RankingKey];
        return gate
          ? [shortName(outcome.result.model), `hybrid-${mode}`, pct(ranking.recallAt5), pct(ranking.recallAt10), num(ranking.mrr), ...gateCells(gate)]
          : [];
      }),
    );
    sections.push(
      `## Full pipeline with the production gate (${label})\n\n${table(
        ['model', 'config', 'R@5', 'R@10', 'MRR', 'pre-gate recall', 'post-gate recall', 'gate FN', 'off-topic FP', 'abstain acc', 'wrong evidence', 'coverage'],
        gateRows,
      )}`,
    );
    const categoryRows = CATEGORIES.filter((category) => BENCHMARK_CASES.some((testCase) => testCase.category === category && testCase.relevantClauses.length > 0)).map(
      (category) => [category, ...completed.flatMap((outcome) => [categoryMrr(outcome.result, split, 'vector-off', category), categoryMrr(outcome.result, split, 'hybrid-multi', category)])],
    );
    sections.push(
      `## Per-category MRR (${label})\n\n${table(
        ['category', ...completed.flatMap((outcome) => [`${shortName(outcome.result.model)} vector-off`, `${shortName(outcome.result.model)} hybrid-multi`])],
        categoryRows,
      )}`,
    );
    const evidenceRows = CATEGORIES.map((category) => [
      category,
      ...completed.flatMap((outcome) =>
        BENCHMARK_MODES.map((mode) => {
          const rate = outcome.result.splits[split].evidenceRateByCategory[mode]?.[category];
          return rate ? `${rate.found}/${rate.total}` : '-';
        }),
      ),
    ]);
    sections.push(
      `## Evidence found by category, production gate (${label})\n\n${table(
        ['category', ...completed.flatMap((outcome) => BENCHMARK_MODES.map((mode) => `${shortName(outcome.result.model)} ${mode}`))],
        evidenceRows,
      )}`,
    );
    const separationRows = completed.flatMap((outcome) =>
      BENCHMARK_MODES.map((mode) => {
        const separation = outcome.result.splits[split].separation[mode];
        return [shortName(outcome.result.model), mode, num(separation?.bestDistanceAuc), num(separation?.answerableMedian), num(separation?.abstainMedian)];
      }),
    );
    sections.push(
      `## Answerable vs abstain separation by best vector distance (${label})\n\nAUC is scale free and comparable across models; the medians are in each model's own cosine-distance scale and are not comparable across models.\n\n${table(
        ['model', 'mode', 'AUC', 'answerable median distance', 'abstain median distance'],
        separationRows,
      )}`,
    );
  }

  const calibrationRows = completed.flatMap((outcome) => {
    const calibration = outcome.result.calibration;
    if (!calibration) {
      return [];
    }
    return [
      ['dev', 'production', calibration.dev.production],
      ['dev', 'calibrated', calibration.dev.calibrated],
      ['test', 'production', calibration.test.production],
      ['test', 'calibrated', calibration.test.calibrated],
    ].map(([split, kind, gate]) => {
      const summary = gate as GateSummary;
      const thresholds = kind === 'production' ? calibration.production : calibration.chosen;
      return [
        shortName(outcome.result.model),
        String(split),
        String(kind),
        `${thresholds.strongDistance} / ${thresholds.supportedDistance} / ${thresholds.minKeywordCoverage}`,
        pct(summary.gateFalseNegativeRate),
        pct(summary.offTopicFalsePositiveRate),
        pct(summary.abstentionAccuracy),
        pct(summary.wrongEvidenceRate),
        pct(summary.evidenceCoverage),
      ];
    });
  });
  sections.push(
    `## Secondary: per-model gate calibration (multi mode, thresholds chosen on dev only)\n\n${table(
      ['model', 'split', 'threshold set', 'strong / supported / keyword', 'gate FN', 'off-topic FP', 'abstain acc', 'wrong evidence', 'coverage'],
      calibrationRows,
    )}`,
  );

  const performanceRows = completed.map((outcome) => {
    const performance = outcome.result.performance;
    const test = outcome.result.splits.test.latency;
    return [
      shortName(outcome.result.model),
      num(performance?.loadMs, 0),
      num(performance?.coldFirstEmbeddingMs, 1),
      num(performance?.warmQueryMedianMs, 2),
      num(performance?.warmQueryP95Ms, 2),
      num(performance?.warmQueryCpuMsPerQuery, 2),
      num(performance?.passageThroughputPerSecond, 1),
      num(performance?.reindexMs, 0),
      num(performance?.rssAfterEmbeddingMb, 1),
      num(performance?.rssPeakMb, 1),
      String(performance?.vectorIndexBytes ?? '-'),
      `${num(test.off?.retrievalMedianMs, 1)} / ${num(test.multi?.retrievalMedianMs, 1)}`,
      `${num(test.off?.pipelineMedianMs, 1)} / ${num(test.multi?.pipelineMedianMs, 1)}`,
    ];
  });
  sections.push(
    `## Performance\n\nLoad time is measured from the local model cache. Cold first embedding is the first inference after load. Warm latency embeds one query at a time over all ${BENCHMARK_CASES.length} queries.\n\n${table(
      ['model', 'load ms', 'cold first ms', 'warm median ms', 'warm p95 ms', 'cpu ms/query', 'passages/s', 'reindex ms', 'RSS MB', 'peak RSS MB', 'vector bytes', 'retrieval median ms off/multi', 'pipeline median ms off/multi'],
      performanceRows,
    )}`,
  );

  const rerankRows = completed.flatMap((outcome) =>
    SPLITS.flatMap((split) =>
      (['hybrid-off', 'hybrid-off+rerank', 'hybrid-multi', 'hybrid-multi+rerank'] as RankingKey[]).map((key) => {
        const summary = outcome.result.splits[split].ranking[key];
        return [shortName(outcome.result.model), split, key, pct(summary.recallAt5), pct(summary.recallAt10), num(summary.mrr), num(outcome.result.splits[split].rankingNarrative[key].mrr)];
      }),
    ),
  );
  sections.push(
    `## Reranker comparison (separate from the model comparison)\n\n${table(['model', 'split', 'config', 'R@5', 'R@10', 'MRR', 'narrative MRR'], rerankRows)}\n\n${completed
      .map((outcome) => `- ${shortName(outcome.result.model)} rerank latency (test): median ${num(outcome.result.splits.test.rerankLatency.medianMs, 1)} ms, p95 ${num(outcome.result.splits.test.rerankLatency.p95Ms, 1)} ms`)
      .join('\n')}`,
  );
  const rerankCategoryRows = CATEGORIES.filter((category) => BENCHMARK_CASES.some((testCase) => testCase.category === category && testCase.relevantClauses.length > 0)).map(
    (category) => [
      category,
      ...completed.flatMap((outcome) => [categoryMrr(outcome.result, 'test', 'hybrid-multi', category), categoryMrr(outcome.result, 'test', 'hybrid-multi+rerank', category)]),
    ],
  );
  sections.push(
    `## Reranker per category, held-out test split, MRR\n\n${table(
      ['category', ...completed.flatMap((outcome) => [`${shortName(outcome.result.model)} hybrid-multi`, `${shortName(outcome.result.model)} +rerank`])],
      rerankCategoryRows,
    )}`,
  );
  return `${sections.join('\n\n')}\n`;
}

