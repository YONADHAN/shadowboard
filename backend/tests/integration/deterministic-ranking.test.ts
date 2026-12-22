import { describe, expect, it } from 'vitest';
import { RETRIEVAL } from '../../src/config/constants.js';
import type { GateThresholds } from '../../src/intelligence/relevance-gate.js';
import { retrieveBm25 } from '../../src/intelligence/bm25-retriever.js';
import { embedQuery, retrieveVectors } from '../../src/intelligence/vector-retriever.js';
import { retrievalService } from '../../src/services/retrieval.service.js';
import { BENCHMARK_CASES } from '../evaluation/benchmark-dataset.js';
import { prepareEvaluationDatabase } from '../evaluation/retrieval-evaluation.js';
import { SAMPLE_POLICIES } from '../evaluation/sample-policies.js';

const OPEN_GATE: GateThresholds = { strongDistance: 2, supportedDistance: 2, minKeywordCoverage: 0 };
const QUERIES = BENCHMARK_CASES.filter((testCase) => testCase.split === 'dev').slice(0, 25).map((testCase) => testCase.query);

type Ranking = string[];

async function rankAll(expansion: 'off' | 'multi'): Promise<Ranking[]> {
  const rankings: Ranking[] = [];
  for (const query of QUERIES) {
    const result = await retrievalService.search(query, { limit: RETRIEVAL.MAX_LIMIT, thresholds: OPEN_GATE, expansion });
    rankings.push(result.results.map((item) => `${item.policyTitle}|${item.clauseIdentifier ?? ''}|${item.content.length}`));
  }
  return rankings;
}

describe('deterministic ranking', () => {
  it('returns identical rankings on repeated runs over the same index', async () => {
    await prepareEvaluationDatabase();
    const first = await rankAll('multi');
    const second = await rankAll('multi');
    expect(second).toEqual(first);
  });

  it('returns identical rankings when policies are ingested in a different order with new random ids', async () => {
    await prepareEvaluationDatabase(SAMPLE_POLICIES);
    const forwardOff = await rankAll('off');
    const forwardMulti = await rankAll('multi');
    await prepareEvaluationDatabase([...SAMPLE_POLICIES].reverse());
    const reversedOff = await rankAll('off');
    const reversedMulti = await rankAll('multi');
    expect(reversedOff).toEqual(forwardOff);
    expect(reversedMulti).toEqual(forwardMulti);
  });

  it('orders tied keyword and vector matches by stable key', async () => {
    await prepareEvaluationDatabase([...SAMPLE_POLICIES].reverse());
    const bm25 = retrieveBm25('must', RETRIEVAL.CANDIDATE_LIMIT);
    for (let index = 1; index < bm25.length; index += 1) {
      const previous = bm25[index - 1];
      const current = bm25[index];
      if (previous && current && previous.score === current.score) {
        expect(previous.stableKey <= current.stableKey).toBe(true);
      }
    }
    const vectors = retrieveVectors(await embedQuery('must'), RETRIEVAL.CANDIDATE_LIMIT);
    for (let index = 1; index < vectors.length; index += 1) {
      const previous = vectors[index - 1];
      const current = vectors[index];
      if (previous && current && previous.distance === current.distance) {
        expect(previous.stableKey <= current.stableKey).toBe(true);
      }
    }
    expect(bm25.length).toBeGreaterThan(0);
  });
});
