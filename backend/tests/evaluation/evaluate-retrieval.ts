process.env.DATABASE_PATH = ':memory:';
process.env.LOG_LEVEL = process.env.LOG_LEVEL ?? 'silent';
process.env.INGESTION_WORKER_ENABLED = 'false';

const { runRetrievalEvaluation, STAGES } = await import('./retrieval-evaluation.js');
type SetEvaluation = Awaited<ReturnType<typeof runRetrievalEvaluation>>['exploratory'];

function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function score(value: number | null): string {
  return value === null ? '-' : value.toFixed(3);
}

function printSet(set: SetEvaluation, showCases: boolean): void {
  console.log('');
  console.log(`== ${set.name}, ${set.caseCount} queries ==`);
  console.log('stage      R@5     R@10    P@5     MRR');
  for (const stage of STAGES) {
    const metrics = set.stages[stage];
    console.log(
      [stage.padEnd(10), percent(metrics.recallAt5).padEnd(7), percent(metrics.recallAt10).padEnd(7), percent(metrics.precisionAt5).padEnd(7), metrics.mrr.toFixed(3)].join(' '),
    );
  }
  console.log(`maximum possible P@5: ${percent(set.stages.rrf.maxPrecisionAt5)}`);
  console.log('Final evidence pipeline (gate, then rerank, then select)');
  console.log(`  question queries with evidence:     ${percent(set.questionEvidenceRate)}`);
  console.log(`  violation queries with evidence:    ${percent(set.violationEvidenceRate)} (abstained ${percent(set.violationAbstentionRate)})`);
  console.log(`  off-topic queries abstained:        ${percent(set.offTopicAbstentionRate)}`);
  console.log(`  selection coverage, all answerable: ${percent(set.selectionCoverage)}`);
  console.log(`  selection coverage, when evidence:  ${percent(set.selectionCoverageWhenEvidence)}`);
  console.log(`  selection precision, when evidence: ${percent(set.selectionPrecision)}`);
  console.log(`  average selected items / tokens:    ${set.averageSelectedItems.toFixed(2)} / ${set.averageSelectedTokens.toFixed(0)}`);
  if (!showCases) {
    return;
  }
  console.log('id   kind       final                  bm25 vec  rrf  rerank dist   rel-ce  top-ce  selected');
  for (const outcome of set.cases) {
    const rank = (value: number | null): string => String(value ?? '-').padEnd(4);
    console.log(
      [
        outcome.id.padEnd(4),
        outcome.kind.padEnd(10),
        outcome.finalStatus.padEnd(22),
        rank(outcome.firstRelevantRank.bm25),
        rank(outcome.firstRelevantRank.vector),
        rank(outcome.firstRelevantRank.rrf),
        rank(outcome.firstRelevantRank.reranked).padEnd(6),
        score(outcome.bestVectorDistance).padEnd(6),
        score(outcome.relevantRerankScore).padEnd(7),
        score(outcome.topRerankScore).padEnd(7),
        outcome.selectedClauses.join(' | '),
      ].join(' '),
    );
  }
}

const evaluation = await runRetrievalEvaluation();
const showCases = process.argv.includes('--cases');

console.log(`Embedding model: ${evaluation.embeddingModel}`);
console.log(`Reranker model:  ${evaluation.rerankerModel ?? 'disabled'}`);
console.log(`Gate thresholds: ${JSON.stringify(evaluation.thresholds)}`);
console.log('Stages: bm25, vector and rrf are ranked candidate lists with no gate; reranked is the cross-encoder order of the rrf top 20; gated is rrf with the relevance gate.');
printSet(evaluation.exploratory, showCases);
printSet(evaluation.heldOut, showCases);
