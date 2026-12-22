import { randomUUID } from 'node:crypto';
import { openDatabase } from '../../src/database/connection.js';
import { runMigrations } from '../../src/database/init.js';
import { getEmbeddingDimensions, getEmbeddingModelName } from '../../src/intelligence/embedder.js';
import { extractQueryTerms, keywordCoverage } from '../../src/intelligence/query-terms.js';
import type { GateThresholds } from '../../src/intelligence/relevance-gate.js';
import { ensureVectorIndex } from '../../src/intelligence/vector-indexer.js';
import { userRepository } from '../../src/repositories/user.repository.js';
import { prepareVersionFromPages } from '../../src/services/ingestion-pipeline.service.js';
import { policyService } from '../../src/services/policy.service.js';
import { getGateThresholds, retrievalService, type RetrievalEvidence } from '../../src/services/retrieval.service.js';
import { publishPreparedVersion } from '../../src/services/version-publication.service.js';
import { ANSWERABLE_CASES, UNANSWERABLE_CASES, type RetrievalCase } from './retrieval-dataset.js';
import { SAMPLE_POLICIES } from './sample-policies.js';

const EVALUATION_LIMIT = 10;
const OPEN_GATE: GateThresholds = { strongDistance: 2, supportedDistance: 2, minKeywordCoverage: 0 };

export interface CaseOutcome {
  id: string;
  query: string;
  answerable: boolean;
  status: string;
  firstRelevantRank: number | null;
  rankedClauses: string[];
  recallAt5: number;
  recallAt10: number;
  precisionAt5: number;
  bestVectorDistance: number | null;
  topKeywordCoverage: number;
  returnedCount: number;
}

export interface RankingMetrics {
  recallAt5: number;
  recallAt10: number;
  precisionAt5: number;
  maxPrecisionAt5: number;
  mrr: number;
}

export interface RetrievalEvaluation {
  embeddingModel: string;
  thresholds: GateThresholds;
  rankingWithoutGate: RankingMetrics;
  rankingWithGate: RankingMetrics;
  answerableEvidenceRate: number;
  unanswerableAbstentionRate: number;
  rankingCases: CaseOutcome[];
  gatedCases: CaseOutcome[];
}

async function seedSamplePolicies(): Promise<void> {
  runMigrations(openDatabase(':memory:'));
  ensureVectorIndex(getEmbeddingModelName(), getEmbeddingDimensions());
  const adminId = randomUUID();
  userRepository.create({
    id: adminId,
    name: 'Evaluator',
    email: `${adminId}@example.com`,
    passwordHash: 'unused',
    role: 'ADMIN',
    isEmailVerified: true,
    now: Date.now(),
  });
  for (const sample of SAMPLE_POLICIES) {
    const policy = policyService.createPolicy({ title: sample.title, description: null, category: sample.category }, adminId);
    const version = policyService.createVersion(policy.id, { original_filename: null, storage_path: null, file_hash: null }, adminId);
    const pages = sample.pages.map((lines, index) => ({ pageNumber: index + 1, text: lines.join('\n') }));
    publishPreparedVersion(await prepareVersionFromPages(policy.id, version.id, pages));
  }
}

function clausesOf(result: RetrievalEvidence): string[] {
  return (result.clauseIdentifier ?? '').split(',').map((clause) => clause.trim()).filter(Boolean);
}

function isRelevant(result: RetrievalEvidence, testCase: RetrievalCase): boolean {
  return result.policyTitle === testCase.expectedPolicy && clausesOf(result).some((clause) => testCase.relevantClauses.includes(clause));
}

function recallAt(results: RetrievalEvidence[], testCase: RetrievalCase, k: number): number {
  if (testCase.relevantClauses.length === 0) {
    return 0;
  }
  const found = new Set(
    results
      .slice(0, k)
      .filter((result) => result.policyTitle === testCase.expectedPolicy)
      .flatMap(clausesOf)
      .filter((clause) => testCase.relevantClauses.includes(clause)),
  );
  return found.size / testCase.relevantClauses.length;
}

async function evaluateCase(testCase: RetrievalCase, thresholds: GateThresholds): Promise<CaseOutcome> {
  const response = await retrievalService.search(testCase.query, { limit: EVALUATION_LIMIT, thresholds });
  const queryTerms = extractQueryTerms(response.query);
  const firstRelevantIndex = response.results.findIndex((result) => isRelevant(result, testCase));
  const distances = response.results.map((result) => result.vectorDistance).filter((distance): distance is number => distance !== null);
  const top = response.results[0];
  return {
    id: testCase.id,
    query: testCase.query,
    answerable: testCase.expectedPolicy !== null,
    status: response.status,
    firstRelevantRank: firstRelevantIndex >= 0 ? firstRelevantIndex + 1 : null,
    rankedClauses: response.results.map((result) => result.clauseIdentifier ?? '(no clause)'),
    recallAt5: recallAt(response.results, testCase, 5),
    recallAt10: recallAt(response.results, testCase, 10),
    precisionAt5: response.results.slice(0, 5).filter((result) => isRelevant(result, testCase)).length / 5,
    bestVectorDistance: distances.length > 0 ? Math.min(...distances) : null,
    topKeywordCoverage: top ? keywordCoverage(queryTerms, `${top.sectionTitle ?? ''} ${top.content}`) : 0,
    returnedCount: response.results.length,
  };
}

function average(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((total, value) => total + value, 0) / values.length;
}

function rankingMetrics(outcomes: CaseOutcome[]): RankingMetrics {
  const answerable = outcomes.filter((outcome) => outcome.answerable);
  const relevantCounts = ANSWERABLE_CASES.map((testCase) => Math.min(5, testCase.relevantClauses.length) / 5);
  return {
    recallAt5: average(answerable.map((outcome) => outcome.recallAt5)),
    recallAt10: average(answerable.map((outcome) => outcome.recallAt10)),
    precisionAt5: average(answerable.map((outcome) => outcome.precisionAt5)),
    maxPrecisionAt5: average(relevantCounts),
    mrr: average(answerable.map((outcome) => (outcome.firstRelevantRank ? 1 / outcome.firstRelevantRank : 0))),
  };
}

export async function runRetrievalEvaluation(thresholds: GateThresholds = getGateThresholds()): Promise<RetrievalEvaluation> {
  await seedSamplePolicies();
  const allCases = [...ANSWERABLE_CASES, ...UNANSWERABLE_CASES];
  const rankingCases: CaseOutcome[] = [];
  const gatedCases: CaseOutcome[] = [];
  for (const testCase of allCases) {
    rankingCases.push(await evaluateCase(testCase, OPEN_GATE));
    gatedCases.push(await evaluateCase(testCase, thresholds));
  }
  const gatedAnswerable = gatedCases.filter((outcome) => outcome.answerable);
  const gatedUnanswerable = gatedCases.filter((outcome) => !outcome.answerable);
  return {
    embeddingModel: getEmbeddingModelName(),
    thresholds,
    rankingWithoutGate: rankingMetrics(rankingCases),
    rankingWithGate: rankingMetrics(gatedCases),
    answerableEvidenceRate: average(gatedAnswerable.map((outcome) => (outcome.status === 'EVIDENCE_FOUND' ? 1 : 0))),
    unanswerableAbstentionRate: average(gatedUnanswerable.map((outcome) => (outcome.status === 'INSUFFICIENT_EVIDENCE' ? 1 : 0))),
    rankingCases,
    gatedCases,
  };
}
