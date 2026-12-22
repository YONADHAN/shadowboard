process.env.DATABASE_PATH = ':memory:';
process.env.LOG_LEVEL = 'silent';
process.env.INGESTION_WORKER_ENABLED = 'false';

const { prepareEvaluationDatabase } = await import('./retrieval-evaluation.js');
const { retrievalService, planQuery } = await import('../../src/services/retrieval.service.js');
const { extractQueryTerms, keywordCoverage } = await import('../../src/intelligence/query-terms.js');
const { CALIBRATION_CASES } = await import('./retrieval-dataset.js');
const { HOLDOUT_CASES } = await import('./retrieval-holdout-dataset.js');

const OPEN = { strongDistance: 2, supportedDistance: 2, minKeywordCoverage: 0 };
await prepareEvaluationDatabase();

console.log('set  id   answerable  final  rel-dist  rel-bm25  rel-cov  best-dist  best-cov');
for (const [setName, cases] of [['cal', CALIBRATION_CASES], ['hold', HOLDOUT_CASES]] as const) {
  for (const testCase of cases) {
    const open = await retrievalService.search(testCase.query, { limit: 20, thresholds: OPEN, expansion: 'off' });
    const final = await retrievalService.search(testCase.query, { limit: 20, expansion: 'multi' });
    const terms = extractQueryTerms(open.query);
    const relevant = open.results.find((item) => (item.clauseIdentifier ?? '').split(',').some((clause) => testCase.relevantClauses.includes(clause.trim())));
    const coverage = (item: { sectionTitle: string | null; content: string }) => keywordCoverage(terms, `${item.sectionTitle ?? ''} ${item.content}`);
    const distances = open.results.map((item) => item.vectorDistance).filter((value): value is number => value !== null);
    const bestCoverage = Math.max(0, ...open.results.filter((item) => item.bm25Rank !== null).map(coverage));
    console.log(
      [
        setName.padEnd(4),
        testCase.id.padEnd(4),
        String(testCase.relevantClauses.length > 0).padEnd(11),
        (final.status === 'EVIDENCE_FOUND' ? 'found' : 'abst').padEnd(6),
        (relevant?.vectorDistance?.toFixed(3) ?? '-').padEnd(9),
        String(relevant?.bm25Rank ?? '-').padEnd(9),
        (relevant ? coverage(relevant).toFixed(2) : '-').padEnd(8),
        (distances.length ? Math.min(...distances).toFixed(3) : '-').padEnd(10),
        bestCoverage.toFixed(2),
        planQuery(open.query, 'multi').concepts.join(','),
      ].join(' '),
    );
  }
}
