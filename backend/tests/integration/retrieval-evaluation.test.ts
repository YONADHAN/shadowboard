import { afterAll, describe, expect, it } from 'vitest';
import { closeDatabase } from '../../src/database/connection.js';
import { runRetrievalEvaluation } from '../evaluation/retrieval-evaluation.js';

afterAll(() => {
  closeDatabase();
});

describe('retrieval evaluation dataset with the offline hash embedder', () => {
  it('keeps hybrid ranking quality and abstention above the recorded baseline', async () => {
    const evaluation = await runRetrievalEvaluation();

    expect(evaluation.rankingWithoutGate.recallAt10).toBeGreaterThanOrEqual(0.9);
    expect(evaluation.rankingWithoutGate.recallAt5).toBeGreaterThanOrEqual(0.9);
    expect(evaluation.rankingWithoutGate.mrr).toBeGreaterThanOrEqual(0.7);
    expect(evaluation.unanswerableAbstentionRate).toBe(1);
    for (const outcome of evaluation.gatedCases.filter((gated) => gated.status === 'EVIDENCE_FOUND' && gated.answerable)) {
      expect(outcome.firstRelevantRank).not.toBeNull();
    }
  });
});
