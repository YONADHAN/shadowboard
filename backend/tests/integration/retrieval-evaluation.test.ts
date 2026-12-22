import { afterAll, describe, expect, it } from 'vitest';
import { closeDatabase } from '../../src/database/connection.js';
import { runRetrievalEvaluation } from '../evaluation/retrieval-evaluation.js';

afterAll(() => {
  closeDatabase();
});

describe('retrieval evaluation dataset with the offline hash embedder', () => {
  it('keeps hybrid ranking quality, abstention and evidence selection above the recorded baseline', async () => {
    const evaluation = await runRetrievalEvaluation();
    const exploratory = evaluation.exploratory;

    expect(evaluation.rerankerModel).toBeNull();
    expect(exploratory.stages.rrf.recallAt10).toBeGreaterThanOrEqual(0.9);
    expect(exploratory.stages.rrf.recallAt5).toBeGreaterThanOrEqual(0.9);
    expect(exploratory.stages.rrf.mrr).toBeGreaterThanOrEqual(0.7);
    expect(exploratory.stages.reranked).toEqual(exploratory.stages.rrf);
    expect(exploratory.offTopicAbstentionRate).toBe(1);
    expect(evaluation.heldOut.offTopicAbstentionRate).toBe(1);
    for (const outcome of [...exploratory.cases, ...evaluation.heldOut.cases]) {
      expect(outcome.finalStatus).toBe(outcome.gatedStatus);
      if (outcome.finalStatus === 'EVIDENCE_FOUND' && outcome.answerable) {
        expect(outcome.firstRelevantRank.gated).not.toBeNull();
        expect(outcome.selectionCoverage).toBeGreaterThan(0);
      }
      expect(outcome.selectedClauses.length).toBeLessThanOrEqual(6);
      expect(outcome.selectedTokens).toBeLessThanOrEqual(1500);
    }
  });
});
