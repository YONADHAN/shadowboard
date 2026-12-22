import { randomUUID } from 'node:crypto';
import { RETRIEVAL } from '../../src/config/constants.js';
import { openDatabase } from '../../src/database/connection.js';
import { runMigrations } from '../../src/database/init.js';
import { retrieveBm25 } from '../../src/intelligence/bm25-retriever.js';
import { getEmbeddingDimensions, getEmbeddingModelName } from '../../src/intelligence/embedder.js';
import { validateQuery } from '../../src/intelligence/query-validator.js';
import type { GateThresholds } from '../../src/intelligence/relevance-gate.js';
import { rerankCandidates, rerankerModelName } from '../../src/intelligence/reranker.js';
import { ensureVectorIndex } from '../../src/intelligence/vector-indexer.js';
import { embedQuery, retrieveVectors } from '../../src/intelligence/vector-retriever.js';
import { chunkRepository } from '../../src/repositories/chunk.repository.js';
import { userRepository } from '../../src/repositories/user.repository.js';
import { evidenceService } from '../../src/services/evidence.service.js';
import { prepareVersionFromPages } from '../../src/services/ingestion-pipeline.service.js';
import { policyService } from '../../src/services/policy.service.js';
import { getGateThresholds, retrievalService } from '../../src/services/retrieval.service.js';
import { publishPreparedVersion } from '../../src/services/version-publication.service.js';
import { DEV_CASES, HELD_OUT_CASES, type CaseKind, type RetrievalCase } from './retrieval-dataset.js';
import { SAMPLE_POLICIES } from './sample-policies.js';

const OPEN_GATE: GateThresholds = { strongDistance: 2, supportedDistance: 2, minKeywordCoverage: 0 };
const OPEN_GATE_LIMIT = RETRIEVAL.MAX_LIMIT;
const GATED_LIMIT = 10;

export const STAGES = ['bm25', 'vector', 'rrf', 'reranked', 'gated'] as const;
export type Stage = (typeof STAGES)[number];

interface RankedClause {
  policyTitle: string;
  clauseIdentifier: string | null;
}

export interface RankingMetrics {
  recallAt5: number;
  recallAt10: number;
  precisionAt5: number;
  maxPrecisionAt5: number;
  mrr: number;
}

export interface CaseOutcome {
  id: string;
  kind: CaseKind;
  query: string;
  answerable: boolean;
  firstRelevantRank: Record<Stage, number | null>;
  topClauses: Record<Stage, string[]>;
  recallAt5: Record<Stage, number>;
  recallAt10: Record<Stage, number>;
  precisionAt5: Record<Stage, number>;
  bestVectorDistance: number | null;
  relevantRerankScore: number | null;
  topRerankScore: number | null;
  gatedStatus: string;
  finalStatus: string;
  selectedClauses: string[];
  selectedTokens: number;
  selectionCoverage: number;
  selectionPrecision: number;
}

export interface SetEvaluation {
  name: string;
  caseCount: number;
  stages: Record<Stage, RankingMetrics>;
  questionEvidenceRate: number;
  violationEvidenceRate: number;
  violationAbstentionRate: number;
  offTopicAbstentionRate: number;
  selectionCoverage: number;
  selectionCoverageWhenEvidence: number;
  selectionPrecision: number;
  averageSelectedItems: number;
  averageSelectedTokens: number;
  cases: CaseOutcome[];
}

export interface RetrievalEvaluation {
  embeddingModel: string;
  rerankerModel: string | null;
  thresholds: GateThresholds;
  exploratory: SetEvaluation;
  heldOut: SetEvaluation;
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

function clausesOf(result: RankedClause): string[] {
  return (result.clauseIdentifier ?? '').split(',').map((clause) => clause.trim()).filter(Boolean);
}

function isRelevant(result: RankedClause, testCase: RetrievalCase): boolean {
  return result.policyTitle === testCase.expectedPolicy && clausesOf(result).some((clause) => testCase.relevantClauses.includes(clause));
}

function recallAt(results: RankedClause[], testCase: RetrievalCase, k: number): number {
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

function firstRelevant(results: RankedClause[], testCase: RetrievalCase): number | null {
  const index = results.findIndex((result) => isRelevant(result, testCase));
  return index >= 0 ? index + 1 : null;
}

function lookupInOrder(chunkIds: string[]): RankedClause[] {
  const rows = new Map(chunkRepository.findEligibleEvidence(chunkIds).map((row) => [row.chunk_id, row]));
  return chunkIds.flatMap((chunkId) => {
    const row = rows.get(chunkId);
    return row ? [{ policyTitle: row.policy_title, clauseIdentifier: row.clause_identifier }] : [];
  });
}

function average(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((total, value) => total + value, 0) / values.length;
}

function rate(outcomes: CaseOutcome[], predicate: (outcome: CaseOutcome) => boolean): number {
  return average(outcomes.map((outcome) => (predicate(outcome) ? 1 : 0)));
}

async function evaluateCase(testCase: RetrievalCase, thresholds: GateThresholds): Promise<CaseOutcome> {
  const validation = validateQuery(testCase.query);
  if (!validation.valid) {
    throw new Error(`Evaluation query ${testCase.id} is invalid: ${validation.reason}`);
  }
  const query = validation.query;
  const bm25 = lookupInOrder(retrieveBm25(query, RETRIEVAL.CANDIDATE_LIMIT).map((match) => match.chunkId));
  const vectorMatches = retrieveVectors(await embedQuery(query), RETRIEVAL.CANDIDATE_LIMIT);
  const vector = lookupInOrder(vectorMatches.map((match) => match.chunkId));
  const open = await retrievalService.search(query, { limit: OPEN_GATE_LIMIT, thresholds: OPEN_GATE });
  const reranked = await rerankCandidates(query, open.results, OPEN_GATE_LIMIT);
  const gated = await retrievalService.search(query, { limit: GATED_LIMIT, thresholds });
  const bundle = await evidenceService.gather(query, { thresholds });

  const lists: Record<Stage, RankedClause[]> = { bm25, vector, rrf: open.results, reranked: reranked.items, gated: gated.results };
  const firstRelevantRank = {} as Record<Stage, number | null>;
  const topClauses = {} as Record<Stage, string[]>;
  const recallAt5 = {} as Record<Stage, number>;
  const recallAt10 = {} as Record<Stage, number>;
  const precisionAt5 = {} as Record<Stage, number>;
  for (const stage of STAGES) {
    const list = lists[stage];
    firstRelevantRank[stage] = firstRelevant(list, testCase);
    topClauses[stage] = list.slice(0, 4).map((item) => item.clauseIdentifier ?? '(none)');
    recallAt5[stage] = recallAt(list, testCase, 5);
    recallAt10[stage] = recallAt(list, testCase, 10);
    precisionAt5[stage] = list.slice(0, 5).filter((item) => isRelevant(item, testCase)).length / 5;
  }

  const relevantReranked = reranked.items.find((item) => isRelevant(item, testCase));
  const distances = vectorMatches.map((match) => match.distance);
  const relevantSelected = bundle.selected.filter((item) => isRelevant(item, testCase)).length;
  return {
    id: testCase.id,
    kind: testCase.kind,
    query: testCase.query,
    answerable: testCase.expectedPolicy !== null,
    firstRelevantRank,
    topClauses,
    recallAt5,
    recallAt10,
    precisionAt5,
    bestVectorDistance: distances.length > 0 ? Math.min(...distances) : null,
    relevantRerankScore: relevantReranked?.rerankScore ?? null,
    topRerankScore: reranked.items[0]?.rerankScore ?? null,
    gatedStatus: gated.status,
    finalStatus: bundle.status,
    selectedClauses: bundle.selected.map((item) => item.clauseIdentifier ?? '(none)'),
    selectedTokens: bundle.totalTokens,
    selectionCoverage: recallAt(bundle.selected, testCase, bundle.selected.length),
    selectionPrecision: bundle.selected.length > 0 ? relevantSelected / bundle.selected.length : 0,
  };
}

function stageMetrics(outcomes: CaseOutcome[], cases: RetrievalCase[], stage: Stage): RankingMetrics {
  return {
    recallAt5: average(outcomes.map((outcome) => outcome.recallAt5[stage])),
    recallAt10: average(outcomes.map((outcome) => outcome.recallAt10[stage])),
    precisionAt5: average(outcomes.map((outcome) => outcome.precisionAt5[stage])),
    maxPrecisionAt5: average(cases.map((testCase) => Math.min(5, testCase.relevantClauses.length) / 5)),
    mrr: average(
      outcomes.map((outcome) => {
        const rank = outcome.firstRelevantRank[stage];
        return rank ? 1 / rank : 0;
      }),
    ),
  };
}

async function evaluateSet(name: string, cases: RetrievalCase[], thresholds: GateThresholds): Promise<SetEvaluation> {
  const outcomes: CaseOutcome[] = [];
  for (const testCase of cases) {
    outcomes.push(await evaluateCase(testCase, thresholds));
  }
  const answerableCases = cases.filter((testCase) => testCase.expectedPolicy !== null);
  const answerable = outcomes.filter((outcome) => outcome.answerable);
  const found = (outcome: CaseOutcome): boolean => outcome.finalStatus === 'EVIDENCE_FOUND';
  const withEvidence = answerable.filter(found);
  const violations = outcomes.filter((outcome) => outcome.kind === 'violation');
  const stages = Object.fromEntries(STAGES.map((stage) => [stage, stageMetrics(answerable, answerableCases, stage)])) as Record<Stage, RankingMetrics>;
  return {
    name,
    caseCount: cases.length,
    stages,
    questionEvidenceRate: rate(outcomes.filter((outcome) => outcome.kind === 'question'), found),
    violationEvidenceRate: rate(violations, found),
    violationAbstentionRate: rate(violations, (outcome) => !found(outcome)),
    offTopicAbstentionRate: rate(outcomes.filter((outcome) => outcome.kind === 'off-topic'), (outcome) => !found(outcome)),
    selectionCoverage: average(answerable.map((outcome) => outcome.selectionCoverage)),
    selectionCoverageWhenEvidence: average(withEvidence.map((outcome) => outcome.selectionCoverage)),
    selectionPrecision: average(withEvidence.map((outcome) => outcome.selectionPrecision)),
    averageSelectedItems: average(withEvidence.map((outcome) => outcome.selectedClauses.length)),
    averageSelectedTokens: average(withEvidence.map((outcome) => outcome.selectedTokens)),
    cases: outcomes,
  };
}

export async function runRetrievalEvaluation(thresholds: GateThresholds = getGateThresholds()): Promise<RetrievalEvaluation> {
  await seedSamplePolicies();
  return {
    embeddingModel: getEmbeddingModelName(),
    rerankerModel: rerankerModelName(),
    thresholds,
    exploratory: await evaluateSet('Exploratory set (gate thresholds were tuned on it)', DEV_CASES, thresholds),
    heldOut: await evaluateSet('Held-out set (written before measurement, not used for tuning)', HELD_OUT_CASES, thresholds),
  };
}
