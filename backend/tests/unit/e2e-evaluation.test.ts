import { describe, expect, it } from 'vitest';
import { ANALYSIS_STATUSES } from '../../src/config/constants.js';
import { BENCHMARK_CASES } from '../evaluation/benchmark-dataset.js';
import { classifyScenario, locateRelevantClause, type ClassificationInput } from '../evaluation/e2e-evaluation.js';
import { E2E_SCENARIOS } from '../evaluation/e2e-scenarios.js';
import { CALIBRATION_CASES } from '../evaluation/retrieval-dataset.js';
import { HOLDOUT_CASES } from '../evaluation/retrieval-holdout-dataset.js';
import { SAMPLE_POLICIES } from '../evaluation/sample-policies.js';

const base: ClassificationInput = {
  answerable: true,
  evidenceFound: false,
  selectedRelevant: false,
  rankedRelevant: false,
  supportedRelevant: false,
  candidateRelevant: false,
};

describe('end-to-end scenario set', () => {
  const policyText = SAMPLE_POLICIES.flatMap((policy) => policy.pages.flat()).join('\n');

  it('covers every scenario group with unique ids and existing clause ids', () => {
    expect(new Set(E2E_SCENARIOS.map((scenario) => scenario.group)).size).toBe(8);
    expect(new Set(E2E_SCENARIOS.map((scenario) => scenario.id)).size).toBe(E2E_SCENARIOS.length);
    for (const clause of E2E_SCENARIOS.flatMap((scenario) => scenario.expectedClauses)) {
      expect(policyText).toContain(`${clause} `);
    }
  });

  it('keeps expected evidence, statuses and risk consistent with the analysis domain rules', () => {
    for (const scenario of E2E_SCENARIOS) {
      expect(scenario.expectedEvidence === 'abstain').toBe(scenario.expectedClauses.length === 0);
      expect(scenario.expectedStatuses.length).toBeGreaterThan(0);
      expect(scenario.expectedStatuses.every((status) => (ANALYSIS_STATUSES as readonly string[]).includes(status))).toBe(true);
      if (scenario.expectedEvidence === 'abstain') {
        expect(scenario.expectedStatuses).toEqual(['INSUFFICIENT_INFORMATION']);
      }
      if (scenario.expectedStatuses.length === 1 && scenario.expectedStatuses[0] === 'INSUFFICIENT_INFORMATION') {
        expect(scenario.expectedRisk).toEqual(['UNDETERMINED']);
      }
    }
  });

  it('does not reuse queries from any earlier evaluation set', () => {
    const earlier = new Set([...CALIBRATION_CASES, ...HOLDOUT_CASES, ...BENCHMARK_CASES].map((testCase) => testCase.query.toLowerCase()));
    expect(E2E_SCENARIOS.filter((scenario) => earlier.has(scenario.input.toLowerCase()))).toEqual([]);
  });
});

describe('scenario outcome classification', () => {
  it('keeps each failure category distinct', () => {
    expect(classifyScenario({ ...base, evidenceFound: true, selectedRelevant: true, rankedRelevant: true, supportedRelevant: true, candidateRelevant: true })).toBe(
      'CORRECT_CLAUSE_SELECTED',
    );
    expect(classifyScenario({ ...base, evidenceFound: true, candidateRelevant: true })).toBe('INCORRECT_CLAUSE_SELECTED');
    expect(classifyScenario({ ...base, candidateRelevant: true })).toBe('RELEVANT_RETRIEVED_BUT_REJECTED_BY_GATE');
    expect(classifyScenario(base)).toBe('RELEVANT_NOT_RETRIEVED');
    expect(classifyScenario({ ...base, answerable: false })).toBe('CORRECT_ABSTENTION_NO_APPLICABLE_CLAUSE');
    expect(classifyScenario({ ...base, answerable: false, evidenceFound: true })).toBe('FALSE_EVIDENCE_NO_APPLICABLE_CLAUSE');
  });

  it('locates where the relevant clause was lost', () => {
    expect(locateRelevantClause({ ...base, selectedRelevant: true })).toBe('SELECTED');
    expect(locateRelevantClause({ ...base, rankedRelevant: true, supportedRelevant: true, candidateRelevant: true })).toBe('ACCEPTED_BUT_OMITTED_IN_SELECTION');
    expect(locateRelevantClause({ ...base, supportedRelevant: true, candidateRelevant: true })).toBe('ACCEPTED_BUT_BEYOND_RESULT_LIMIT');
    expect(locateRelevantClause({ ...base, candidateRelevant: true })).toBe('RETRIEVED_BUT_REJECTED_BY_GATE');
    expect(locateRelevantClause(base)).toBe('NOT_RETRIEVED');
    expect(locateRelevantClause({ ...base, answerable: false, evidenceFound: true })).toBe('NO_APPLICABLE_CLAUSE');
  });
});
