import { describe, expect, it } from 'vitest';
import { BENCHMARK_CASES, NARRATIVE_CATEGORIES } from '../evaluation/benchmark-dataset.js';
import {
  datasetFingerprint,
  firstRelevantRank,
  percentile,
  recallAt,
  reciprocalRankOf,
  rocAuc,
  summariseGate,
  summariseRanking,
} from '../evaluation/benchmark-metrics.js';
import { CALIBRATION_CASES } from '../evaluation/retrieval-dataset.js';
import { HOLDOUT_CASES } from '../evaluation/retrieval-holdout-dataset.js';
import { SAMPLE_POLICIES } from '../evaluation/sample-policies.js';

const SEC = 'Information Security Policy';
const FIN = 'Financial Compliance Policy';
const ABSTAIN_CATEGORIES = ['no-policy', 'off-topic', 'insufficient'];

describe('benchmark dataset', () => {
  const policyText = SAMPLE_POLICIES.flatMap((policy) => policy.pages.flat()).join('\n');

  it('has at least 150 queries across the 12 required categories', () => {
    expect(BENCHMARK_CASES.length).toBeGreaterThanOrEqual(150);
    expect(new Set(BENCHMARK_CASES.map((testCase) => testCase.category)).size).toBe(12);
  });

  it('uses unique ids and only clause ids that exist in the sample policies', () => {
    expect(new Set(BENCHMARK_CASES.map((testCase) => testCase.id)).size).toBe(BENCHMARK_CASES.length);
    for (const clause of BENCHMARK_CASES.flatMap((testCase) => testCase.relevantClauses)) {
      expect(policyText).toContain(`${clause} `);
    }
  });

  it('expects abstention exactly for the no-policy, off-topic and insufficient categories', () => {
    for (const testCase of BENCHMARK_CASES) {
      const abstain = ABSTAIN_CATEGORIES.includes(testCase.category);
      expect(testCase.expected).toBe(abstain ? 'abstain' : 'evidence');
      expect(testCase.relevantClauses.length === 0).toBe(abstain);
    }
  });

  it('splits every category into disjoint dev and test sets', () => {
    const dev = BENCHMARK_CASES.filter((testCase) => testCase.split === 'dev');
    const test = BENCHMARK_CASES.filter((testCase) => testCase.split === 'test');
    expect(dev.length + test.length).toBe(BENCHMARK_CASES.length);
    expect(dev.some((devCase) => test.some((testCase) => testCase.id === devCase.id || testCase.query === devCase.query))).toBe(false);
    for (const category of new Set(BENCHMARK_CASES.map((testCase) => testCase.category))) {
      expect(dev.some((testCase) => testCase.category === category)).toBe(true);
      expect(test.some((testCase) => testCase.category === category)).toBe(true);
    }
  });

  it('does not reuse queries from the calibration or prior held-out sets or copy policy sentences', () => {
    const prior = new Set([...CALIBRATION_CASES, ...HOLDOUT_CASES].map((testCase) => testCase.query.toLowerCase()));
    for (const testCase of BENCHMARK_CASES) {
      expect(prior.has(testCase.query.toLowerCase())).toBe(false);
      if (testCase.query.split(/\s+/).length >= 4) {
        expect(policyText.toLowerCase()).not.toContain(testCase.query.toLowerCase().replace(/[.?]$/, ''));
      }
    }
  });

  it('keeps narrative categories answerable', () => {
    expect(BENCHMARK_CASES.filter((testCase) => NARRATIVE_CATEGORIES.includes(testCase.category)).every((testCase) => testCase.relevantClauses.length > 0)).toBe(true);
  });

  it('has a stable fingerprint', () => {
    expect(datasetFingerprint(BENCHMARK_CASES)).toBe(datasetFingerprint([...BENCHMARK_CASES]));
    expect(datasetFingerprint(BENCHMARK_CASES.slice(1))).not.toBe(datasetFingerprint(BENCHMARK_CASES));
  });
});

describe('benchmark metrics', () => {
  const ranked = [
    { policyTitle: SEC, clauseIdentifier: 'SEC-3.1' },
    { policyTitle: FIN, clauseIdentifier: 'SEC-2.1' },
    { policyTitle: SEC, clauseIdentifier: 'SEC-2.1, SEC-2.2' },
    { policyTitle: SEC, clauseIdentifier: 'SEC-2.4' },
  ];

  it('counts a clause as relevant only in its own policy and measures clause recall', () => {
    expect(firstRelevantRank(ranked, ['SEC-2.1'])).toBe(3);
    expect(recallAt(ranked, ['SEC-2.1', 'SEC-2.4'], 3)).toBe(0.5);
    expect(recallAt(ranked, ['SEC-2.1', 'SEC-2.4'], 4)).toBe(1);
    expect(recallAt(ranked, [], 4)).toBe(0);
  });

  it('computes reciprocal rank and averages ranking metrics over answerable queries only', () => {
    expect(reciprocalRankOf(ranked, ['SEC-2.4'])).toBe(0.25);
    expect(reciprocalRankOf(ranked, ['FIN-1.1'])).toBe(0);
    const summary = summariseRanking([
      { results: ranked, relevantClauses: ['SEC-3.1'] },
      { results: ranked, relevantClauses: ['SEC-2.4'] },
      { results: ranked, relevantClauses: [] },
    ]);
    expect(summary).toEqual({ count: 2, recallAt1: 0.5, recallAt3: 0.5, recallAt5: 1, recallAt10: 1, mrr: (1 + 0.25) / 2 });
  });

  it('computes abstention, false positives, false negatives and wrong evidence', () => {
    const summary = summariseGate([
      { answerable: true, evidenceFound: true, hasRelevantEvidence: true, evidenceRecall: 1, candidateRecall: 1 },
      { answerable: true, evidenceFound: true, hasRelevantEvidence: false, evidenceRecall: 0, candidateRecall: 0.5 },
      { answerable: true, evidenceFound: false, hasRelevantEvidence: false, evidenceRecall: 0, candidateRecall: 1 },
      { answerable: false, evidenceFound: false, hasRelevantEvidence: false, evidenceRecall: 0, candidateRecall: 0 },
      { answerable: false, evidenceFound: true, hasRelevantEvidence: false, evidenceRecall: 0, candidateRecall: 0 },
    ]);
    expect(summary.gateFalseNegativeRate).toBeCloseTo(1 / 3);
    expect(summary.offTopicFalsePositiveRate).toBe(0.5);
    expect(summary.abstentionAccuracy).toBeCloseTo(3 / 5);
    expect(summary.wrongEvidenceRate).toBe(0.5);
    expect(summary.preGateCandidateRecall).toBeCloseTo(2.5 / 3);
    expect(summary.postGateEvidenceRecall).toBeCloseTo(1 / 3);
    expect(summary.evidenceCoverage).toBe(0.5);
  });

  it('computes a scale-free AUC and percentiles', () => {
    expect(rocAuc([0.9, 0.8], [0.1, 0.2])).toBe(1);
    expect(rocAuc([0.5], [0.5])).toBe(0.5);
    expect(rocAuc([0.9 * 10, 0.8 * 10], [0.1 * 10, 0.2 * 10])).toBe(1);
    expect(rocAuc([], [1])).toBeNull();
    expect(percentile([5, 1, 3, 2, 4], 0.5)).toBe(3);
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.95)).toBe(10);
  });
});
