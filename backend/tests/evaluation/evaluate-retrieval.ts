process.env.DATABASE_PATH = ':memory:';
process.env.LOG_LEVEL = process.env.LOG_LEVEL ?? 'silent';
process.env.INGESTION_WORKER_ENABLED = 'false';

const { runRetrievalEvaluation, RANKING_CONFIGS, GATED_CONFIGS } = await import('./retrieval-evaluation.js');
type SetEvaluation = NonNullable<Awaited<ReturnType<typeof runRetrievalEvaluation>>['holdout']>;

function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function rank(value: number | null): string {
  return String(value ?? '-').padEnd(4);
}

function printSet(set: SetEvaluation, showCases: boolean): void {
  console.log('');
  console.log(`== ${set.name}: ${set.caseCount} queries, ${set.answerableCount} answerable, ${set.abstainCount} should abstain ==`);
  console.log('Candidate ranking before the gate (answerable queries)');
  console.log('config         R@5     R@10    P@5     MRR');
  for (const config of RANKING_CONFIGS) {
    const metrics = set.ranking[config];
    console.log([config.padEnd(14), percent(metrics.recallAt5).padEnd(7), percent(metrics.recallAt10).padEnd(7), percent(metrics.precisionAt5).padEnd(7), metrics.mrr.toFixed(3)].join(' '));
  }
  console.log(`maximum possible P@5: ${percent(set.ranking.single.maxPrecisionAt5)}`);
  console.log('Final pipeline with the relevance gate (gate, rerank, select)');
  console.log('config     gate-FN  offtopic-FP  abstain-acc  coverage  wrong-evid  items  retrieval-ms  rerank-ms');
  for (const config of GATED_CONFIGS) {
    const metrics = set.gate[config];
    console.log(
      [
        config.padEnd(10),
        percent(metrics.gateFalseNegativeRate).padEnd(8),
        percent(metrics.offTopicFalsePositiveRate).padEnd(12),
        percent(metrics.abstentionAccuracy).padEnd(12),
        percent(metrics.evidenceCoverage).padEnd(9),
        percent(metrics.wrongEvidenceRate).padEnd(11),
        metrics.averageSelectedItems.toFixed(2).padEnd(6),
        metrics.averageRetrievalMs.toFixed(1).padEnd(13),
        metrics.averageRerankMs.toFixed(1),
      ].join(' '),
    );
  }
  console.log('Evidence found by query kind (found/total)');
  for (const [kind, byConfig] of Object.entries(set.evidenceRateByKind)) {
    console.log(`  ${kind.padEnd(18)} ${GATED_CONFIGS.map((config) => `${config} ${byConfig[config].found}/${byConfig[config].total}`).join('   ')}`);
  }
  if (!showCases) {
    return;
  }
  console.log('id   kind              cpt var  single exp  multi rerank  single-final           multi-final            multi selected');
  for (const outcome of set.cases) {
    console.log(
      [
        outcome.id.padEnd(4),
        outcome.kind.padEnd(17),
        String(outcome.conceptCount).padEnd(3),
        String(outcome.variantCount).padEnd(4),
        rank(outcome.firstRelevantRank.single).padEnd(6),
        rank(outcome.firstRelevantRank.expanded),
        rank(outcome.firstRelevantRank.multi).padEnd(5),
        rank(outcome.firstRelevantRank['multi+rerank']).padEnd(6),
        outcome.gated.single.status.padEnd(22),
        outcome.gated.multi.status.padEnd(22),
        outcome.gated.multi.selectedClauses.join(' | '),
      ].join(' '),
    );
  }
}

const showCases = process.argv.includes('--cases');
const includeHoldout = process.argv.includes('--holdout');
const evaluation = await runRetrievalEvaluation({ includeHoldout });

console.log(`Embedding model: ${evaluation.embeddingModel}`);
console.log(`Reranker model:  ${evaluation.rerankerModel ?? 'disabled'}`);
console.log(`Gate thresholds: ${JSON.stringify(evaluation.thresholds)}`);
printSet(evaluation.calibration, showCases);
if (evaluation.holdout) {
  printSet(evaluation.holdout, showCases);
} else {
  console.log('');
  console.log('Held-out set not evaluated. Pass --holdout to include it.');
}
