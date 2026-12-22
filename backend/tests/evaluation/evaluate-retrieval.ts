process.env.DATABASE_PATH = ':memory:';
process.env.LOG_LEVEL = process.env.LOG_LEVEL ?? 'silent';
process.env.INGESTION_WORKER_ENABLED = 'false';

const { runRetrievalEvaluation } = await import('./retrieval-evaluation.js');

function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function formatDistance(value: number | null): string {
  return value === null ? '-' : value.toFixed(3);
}

const evaluation = await runRetrievalEvaluation();
const showCases = process.argv.includes('--cases');

console.log(`Embedding model: ${evaluation.embeddingModel}`);
console.log(`Gate thresholds: ${JSON.stringify(evaluation.thresholds)}`);
console.log('');
console.log('Ranking quality (gate disabled, top 10)');
console.log(`  Recall@5     ${percent(evaluation.rankingWithoutGate.recallAt5)}`);
console.log(`  Recall@10    ${percent(evaluation.rankingWithoutGate.recallAt10)}`);
console.log(`  Precision@5  ${percent(evaluation.rankingWithoutGate.precisionAt5)} (maximum possible ${percent(evaluation.rankingWithoutGate.maxPrecisionAt5)})`);
console.log(`  MRR          ${evaluation.rankingWithoutGate.mrr.toFixed(3)}`);
console.log('');
console.log('End to end (gate enabled)');
console.log(`  Recall@5     ${percent(evaluation.rankingWithGate.recallAt5)}`);
console.log(`  Recall@10    ${percent(evaluation.rankingWithGate.recallAt10)}`);
console.log(`  Precision@5  ${percent(evaluation.rankingWithGate.precisionAt5)}`);
console.log(`  MRR          ${evaluation.rankingWithGate.mrr.toFixed(3)}`);
console.log(`  Evidence found for answerable queries:   ${percent(evaluation.answerableEvidenceRate)}`);
console.log(`  Abstention on unanswerable queries:      ${percent(evaluation.unanswerableAbstentionRate)}`);

if (showCases) {
  console.log('');
  console.log('id   status                 rank  best-dist  top-cov  returned  top clauses (gate disabled)');
  evaluation.gatedCases.forEach((gated, index) => {
    const ranking = evaluation.rankingCases[index];
    console.log(
      [
        gated.id.padEnd(4),
        gated.status.padEnd(22),
        String(ranking?.firstRelevantRank ?? '-').padEnd(5),
        formatDistance(ranking?.bestVectorDistance ?? null).padEnd(10),
        (ranking?.topKeywordCoverage ?? 0).toFixed(2).padEnd(8),
        String(gated.returnedCount).padEnd(9),
        (ranking?.rankedClauses ?? []).slice(0, 4).join(' | '),
      ].join(' '),
    );
  });
}
