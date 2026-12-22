import { afterAll, describe, expect, it } from 'vitest';
import { closeDatabase } from '../../src/database/connection.js';
import { GATED_CONFIGS, runRetrievalEvaluation } from '../evaluation/retrieval-evaluation.js';

afterAll(() => {
  closeDatabase();
});

describe('retrieval evaluation datasets with the offline hash embedder', () => {
  it('keeps ranking quality, abstention and evidence limits above the recorded baseline', async () => {
    const evaluation = await runRetrievalEvaluation();
    const calibration = evaluation.calibration;
    const holdout = evaluation.holdout;

    expect(evaluation.rerankerModel).toBeNull();
    expect(holdout).not.toBeNull();
    expect(calibration.ranking.single.recallAt10).toBeGreaterThanOrEqual(0.85);
    expect(calibration.ranking.multi.recallAt10).toBeGreaterThanOrEqual(0.95);
    expect(calibration.ranking.multi.mrr).toBeGreaterThanOrEqual(calibration.ranking.single.mrr);
    expect(calibration.gate.multi.gateFalseNegativeRate).toBeLessThanOrEqual(calibration.gate.single.gateFalseNegativeRate);
    for (const set of [calibration, holdout]) {
      if (!set) {
        continue;
      }
      for (const config of GATED_CONFIGS) {
        expect(set.gate[config].offTopicFalsePositiveRate).toBe(0);
      }
      for (const outcome of set.cases) {
        for (const config of GATED_CONFIGS) {
          expect(outcome.gated[config].selectedClauses.length).toBeLessThanOrEqual(6);
          if (!outcome.answerable) {
            expect(outcome.gated[config].status).toBe('INSUFFICIENT_EVIDENCE');
          }
        }
      }
    }
  });
});
