import { createHash } from 'node:crypto';
import type { BenchmarkCase, BenchmarkCategory } from './benchmark-dataset.js';

export const POLICY_BY_PREFIX: Record<string, string> = {
  SEC: 'Information Security Policy',
  COC: 'Employee Code of Conduct',
  FIN: 'Financial Compliance Policy',
};

export interface RankedClause {
  policyTitle: string;
  clauseIdentifier: string | null;
}

export interface RankingSummary {
  count: number;
  recallAt1: number;
  recallAt3: number;
  recallAt5: number;
  recallAt10: number;
  mrr: number;
}

export interface GateCaseOutcome {
  answerable: boolean;
  evidenceFound: boolean;
  hasRelevantEvidence: boolean;
  evidenceRecall: number;
  candidateRecall: number;
}

export interface GateSummary {
  answerableCount: number;
  abstainCount: number;
  preGateCandidateRecall: number;
  postGateEvidenceRecall: number;
  gateFalseNegativeRate: number;
  offTopicFalsePositiveRate: number;
  abstentionAccuracy: number;
  wrongEvidenceRate: number;
  evidenceCoverage: number;
}

export function clausesOf(result: RankedClause): string[] {
  return (result.clauseIdentifier ?? '')
    .split(',')
    .map((clause) => clause.trim())
    .filter(Boolean);
}

export function relevantClausesIn(result: RankedClause, relevantClauses: string[]): string[] {
  return clausesOf(result).filter(
    (clause) => relevantClauses.includes(clause) && POLICY_BY_PREFIX[clause.split('-')[0] ?? ''] === result.policyTitle,
  );
}

export function recallAt(results: RankedClause[], relevantClauses: string[], k: number): number {
  if (relevantClauses.length === 0) {
    return 0;
  }
  const found = new Set(results.slice(0, k).flatMap((result) => relevantClausesIn(result, relevantClauses)));
  return found.size / relevantClauses.length;
}

export function firstRelevantRank(results: RankedClause[], relevantClauses: string[]): number | null {
  const index = results.findIndex((result) => relevantClausesIn(result, relevantClauses).length > 0);
  return index >= 0 ? index + 1 : null;
}

export function reciprocalRankOf(results: RankedClause[], relevantClauses: string[]): number {
  const rank = firstRelevantRank(results, relevantClauses);
  return rank ? 1 / rank : 0;
}

export function average(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((total, value) => total + value, 0) / values.length;
}

export function percentile(values: number[], fraction: number): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((left, right) => left - right);
  const position = Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1));
  return sorted[position] ?? 0;
}

export function summariseRanking(entries: { results: RankedClause[]; relevantClauses: string[] }[]): RankingSummary {
  const answerable = entries.filter((entry) => entry.relevantClauses.length > 0);
  return {
    count: answerable.length,
    recallAt1: average(answerable.map((entry) => recallAt(entry.results, entry.relevantClauses, 1))),
    recallAt3: average(answerable.map((entry) => recallAt(entry.results, entry.relevantClauses, 3))),
    recallAt5: average(answerable.map((entry) => recallAt(entry.results, entry.relevantClauses, 5))),
    recallAt10: average(answerable.map((entry) => recallAt(entry.results, entry.relevantClauses, 10))),
    mrr: average(answerable.map((entry) => reciprocalRankOf(entry.results, entry.relevantClauses))),
  };
}

export function summariseGate(outcomes: GateCaseOutcome[]): GateSummary {
  const answerable = outcomes.filter((outcome) => outcome.answerable);
  const abstain = outcomes.filter((outcome) => !outcome.answerable);
  const answeredWithEvidence = answerable.filter((outcome) => outcome.evidenceFound);
  return {
    answerableCount: answerable.length,
    abstainCount: abstain.length,
    preGateCandidateRecall: average(answerable.map((outcome) => outcome.candidateRecall)),
    postGateEvidenceRecall: average(answerable.map((outcome) => (outcome.evidenceFound ? outcome.evidenceRecall : 0))),
    gateFalseNegativeRate: average(answerable.map((outcome) => (outcome.evidenceFound ? 0 : 1))),
    offTopicFalsePositiveRate: average(abstain.map((outcome) => (outcome.evidenceFound ? 1 : 0))),
    abstentionAccuracy: average(outcomes.map((outcome) => (outcome.evidenceFound === outcome.answerable ? 1 : 0))),
    wrongEvidenceRate: average(answeredWithEvidence.map((outcome) => (outcome.hasRelevantEvidence ? 0 : 1))),
    evidenceCoverage: average(answeredWithEvidence.map((outcome) => outcome.evidenceRecall)),
  };
}

export function rocAuc(positives: number[], negatives: number[]): number | null {
  if (positives.length === 0 || negatives.length === 0) {
    return null;
  }
  let wins = 0;
  for (const positive of positives) {
    for (const negative of negatives) {
      wins += positive > negative ? 1 : positive === negative ? 0.5 : 0;
    }
  }
  return wins / (positives.length * negatives.length);
}

export function groupByCategory<T extends { category: BenchmarkCategory }>(items: T[]): Map<BenchmarkCategory, T[]> {
  const groups = new Map<BenchmarkCategory, T[]>();
  for (const item of items) {
    const group = groups.get(item.category) ?? [];
    group.push(item);
    groups.set(item.category, group);
  }
  return groups;
}

export function fingerprint(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export function datasetFingerprint(cases: BenchmarkCase[]): string {
  return fingerprint(cases.map((testCase) => [testCase.id, testCase.split, testCase.category, testCase.query, testCase.relevantClauses]));
}
