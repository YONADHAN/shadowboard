import { describe, expect, it } from 'vitest';
import { runE2eEvaluation } from '../evaluation/e2e-evaluation.js';
import { E2E_SCENARIOS } from '../evaluation/e2e-scenarios.js';

const SUBSET = [...new Set(E2E_SCENARIOS.map((scenario) => scenario.group))].flatMap((group) => E2E_SCENARIOS.filter((scenario) => scenario.group === group).slice(0, 2));

describe('end-to-end evaluation harness', () => {
  it('traces every stage, agrees with the production gate and is reproducible', async () => {
    const first = await runE2eEvaluation(SUBSET);
    const second = await runE2eEvaluation(SUBSET);
    expect(first.replayMismatches).toEqual([]);
    expect(first.traces).toHaveLength(SUBSET.length);
    for (const trace of first.traces) {
      expect(trace.generatedQueries[0]).toEqual({ text: trace.query, source: 'original' });
      expect(trace.fused.length).toBeGreaterThan(0);
      if (trace.outcome === 'CORRECT_CLAUSE_SELECTED') {
        expect(trace.selected.some((entry) => entry.relevant)).toBe(true);
      }
    }
    const strip = (value: typeof first) => value.traces.map(({ durations: _durations, ...rest }) => rest);
    expect(strip(second)).toEqual(strip(first));
    expect(first.overall.count).toBe(SUBSET.length);
  });
});
