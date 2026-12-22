import { randomUUID } from 'node:crypto';
import { RETRIEVAL } from '../../src/config/constants.js';
import { openDatabase } from '../../src/database/connection.js';
import { runMigrations } from '../../src/database/init.js';
import { getEmbeddingDimensions, getEmbeddingModelName } from '../../src/intelligence/embedder.js';
import type { ExpansionMode } from '../../src/intelligence/query-understanding.js';
import type { GateThresholds } from '../../src/intelligence/relevance-gate.js';
import { rerankCandidates, rerankerModelName } from '../../src/intelligence/reranker.js';
import { ensureVectorIndex } from '../../src/intelligence/vector-indexer.js';
import { userRepository } from '../../src/repositories/user.repository.js';
import { evidenceService } from '../../src/services/evidence.service.js';
import { prepareVersionFromPages } from '../../src/services/ingestion-pipeline.service.js';
import { policyService } from '../../src/services/policy.service.js';
import { getGateThresholds, planQuery, retrievalService } from '../../src/services/retrieval.service.js';
import { publishPreparedVersion } from '../../src/services/version-publication.service.js';
import { CALIBRATION_CASES, type CaseKind, type RetrievalCase } from './retrieval-dataset.js';
import { HOLDOUT_CASES } from './retrieval-holdout-dataset.js';
import { SAMPLE_POLICIES, type SamplePolicy } from './sample-policies.js';

const OPEN_GATE: GateThresholds = { strongDistance: 2, supportedDistance: 2, minKeywordCoverage: 0 };
const POLICY_BY_PREFIX: Record<string, string> = {
  SEC: 'Information Security Policy',
  COC: 'Employee Code of Conduct',
  FIN: 'Financial Compliance Policy',
};

export const RANKING_CONFIGS = ['single', 'expanded', 'multi', 'multi+rerank'] as const;
export type RankingConfig = (typeof RANKING_CONFIGS)[number];
export const GATED_CONFIGS = ['single', 'expanded', 'multi'] as const;
export type GatedConfig = (typeof GATED_CONFIGS)[number];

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

export interface GateMetrics {
  gateFalseNegativeRate: number;
  offTopicFalsePositiveRate: number;
  abstentionAccuracy: number;
  evidenceCoverage: number;
  wrongEvidenceRate: number;
  averageSelectedItems: number;
  averageRetrievalMs: number;
  averageRerankMs: number;
}

export interface GatedOutcome {
  status: string;
  selectedClauses: string[];
  coverage: number;
  hasRelevant: boolean;
  retrievalMs: number;
  embeddingMs: number;
  rerankMs: number;
}

export interface CaseOutcome {
  id: string;
  kind: CaseKind;
  answerable: boolean;
  conceptCount: number;
  variantCount: number;
  firstRelevantRank: Record<RankingConfig, number | null>;
  recallAt5: Record<RankingConfig, number>;
  recallAt10: Record<RankingConfig, number>;
  precisionAt5: Record<RankingConfig, number>;
  gated: Record<GatedConfig, GatedOutcome>;
}

export interface SetEvaluation {
  name: string;
  caseCount: number;
  answerableCount: number;
  abstainCount: number;
  ranking: Record<RankingConfig, RankingMetrics>;
  gate: Record<GatedConfig, GateMetrics>;
  evidenceRateByKind: Record<string, Record<GatedConfig, { found: number; total: number }>>;
  cases: CaseOutcome[];
}

export interface RetrievalEvaluation {
  embeddingModel: string;
  rerankerModel: string | null;
  thresholds: GateThresholds;
  calibration: SetEvaluation;
  holdout: SetEvaluation | null;
}

export async function prepareEvaluationDatabase(policies: SamplePolicy[] = SAMPLE_POLICIES): Promise<void> {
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
  for (const sample of policies) {
    const policy = policyService.createPolicy({ title: sample.title, description: null, category: sample.category }, adminId);
    const version = policyService.createVersion(policy.id, { original_filename: null, storage_path: null, file_hash: null }, adminId);
    const pages = sample.pages.map((lines, index) => ({ pageNumber: index + 1, text: lines.join('\n') }));
    publishPreparedVersion(await prepareVersionFromPages(policy.id, version.id, pages));
  }
}

function clausesOf(result: RankedClause): string[] {
  return (result.clauseIdentifier ?? '').split(',').map((clause) => clause.trim()).filter(Boolean);
}

function relevantClausesIn(result: RankedClause, testCase: RetrievalCase): string[] {
  return clausesOf(result).filter(
    (clause) => testCase.relevantClauses.includes(clause) && POLICY_BY_PREFIX[clause.split('-')[0] ?? ''] === result.policyTitle,
  );
}

function isRelevant(result: RankedClause, testCase: RetrievalCase): boolean {
  return relevantClausesIn(result, testCase).length > 0;
}

function recallAt(results: RankedClause[], testCase: RetrievalCase, k: number): number {
  if (testCase.relevantClauses.length === 0) {
    return 0;
  }
  const found = new Set(results.slice(0, k).flatMap((result) => relevantClausesIn(result, testCase)));
  return found.size / testCase.relevantClauses.length;
}

function firstRelevant(results: RankedClause[], testCase: RetrievalCase): number | null {
  const index = results.findIndex((result) => isRelevant(result, testCase));
  return index >= 0 ? index + 1 : null;
}

function average(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((total, value) => total + value, 0) / values.length;
}

function expansionFor(config: GatedConfig): ExpansionMode {
  return config === 'single' ? 'off' : config;
}

async function gatedOutcome(testCase: RetrievalCase, config: GatedConfig, thresholds: GateThresholds): Promise<GatedOutcome> {
  const bundle = await evidenceService.gather(testCase.query, { thresholds, expansion: expansionFor(config) });
  return {
    status: bundle.status,
    selectedClauses: bundle.selected.map((item) => item.clauseIdentifier ?? '(none)'),
    coverage: recallAt(bundle.selected, testCase, bundle.selected.length),
    hasRelevant: bundle.selected.some((item) => isRelevant(item, testCase)),
    retrievalMs: bundle.retrieval.durationMs,
    embeddingMs: bundle.retrieval.embeddingDurationMs,
    rerankMs: bundle.rerank.durationMs,
  };
}

async function evaluateCase(testCase: RetrievalCase, thresholds: GateThresholds): Promise<CaseOutcome> {
  const single = await retrievalService.search(testCase.query, { limit: RETRIEVAL.MAX_LIMIT, thresholds: OPEN_GATE, expansion: 'off' });
  const expanded = await retrievalService.search(testCase.query, { limit: RETRIEVAL.MAX_LIMIT, thresholds: OPEN_GATE, expansion: 'expanded' });
  const multi = await retrievalService.search(testCase.query, { limit: RETRIEVAL.MAX_LIMIT, thresholds: OPEN_GATE, expansion: 'multi' });
  const reranked = await rerankCandidates(single.query, multi.results, RETRIEVAL.MAX_LIMIT);
  const lists: Record<RankingConfig, RankedClause[]> = {
    single: single.results,
    expanded: expanded.results,
    multi: multi.results,
    'multi+rerank': reranked.items,
  };
  const firstRelevantRank = {} as Record<RankingConfig, number | null>;
  const recallAt5 = {} as Record<RankingConfig, number>;
  const recallAt10 = {} as Record<RankingConfig, number>;
  const precisionAt5 = {} as Record<RankingConfig, number>;
  for (const config of RANKING_CONFIGS) {
    const list = lists[config];
    firstRelevantRank[config] = firstRelevant(list, testCase);
    recallAt5[config] = recallAt(list, testCase, 5);
    recallAt10[config] = recallAt(list, testCase, 10);
    precisionAt5[config] = list.slice(0, 5).filter((item) => isRelevant(item, testCase)).length / 5;
  }
  const gated = {} as Record<GatedConfig, GatedOutcome>;
  for (const config of GATED_CONFIGS) {
    gated[config] = await gatedOutcome(testCase, config, thresholds);
  }
  const plan = planQuery(single.query, 'multi');
  return {
    id: testCase.id,
    kind: testCase.kind,
    answerable: testCase.relevantClauses.length > 0,
    conceptCount: plan.concepts.length,
    variantCount: plan.variants.length,
    firstRelevantRank,
    recallAt5,
    recallAt10,
    precisionAt5,
    gated,
  };
}

function rankingMetrics(answerable: CaseOutcome[], cases: RetrievalCase[], config: RankingConfig): RankingMetrics {
  return {
    recallAt5: average(answerable.map((outcome) => outcome.recallAt5[config])),
    recallAt10: average(answerable.map((outcome) => outcome.recallAt10[config])),
    precisionAt5: average(answerable.map((outcome) => outcome.precisionAt5[config])),
    maxPrecisionAt5: average(cases.filter((testCase) => testCase.relevantClauses.length > 0).map((testCase) => Math.min(5, testCase.relevantClauses.length) / 5)),
    mrr: average(
      answerable.map((outcome) => {
        const rank = outcome.firstRelevantRank[config];
        return rank ? 1 / rank : 0;
      }),
    ),
  };
}

function gateMetrics(outcomes: CaseOutcome[], config: GatedConfig): GateMetrics {
  const answerable = outcomes.filter((outcome) => outcome.answerable);
  const unanswerable = outcomes.filter((outcome) => !outcome.answerable);
  const found = (outcome: CaseOutcome): boolean => outcome.gated[config].status === 'EVIDENCE_FOUND';
  const answeredWithEvidence = answerable.filter(found);
  const withEvidence = outcomes.filter(found);
  return {
    gateFalseNegativeRate: average(answerable.map((outcome) => (found(outcome) ? 0 : 1))),
    offTopicFalsePositiveRate: average(unanswerable.map((outcome) => (found(outcome) ? 1 : 0))),
    abstentionAccuracy: average(outcomes.map((outcome) => (found(outcome) === outcome.answerable ? 1 : 0))),
    evidenceCoverage: average(answerable.map((outcome) => outcome.gated[config].coverage)),
    wrongEvidenceRate: average(answeredWithEvidence.map((outcome) => (outcome.gated[config].hasRelevant ? 0 : 1))),
    averageSelectedItems: average(withEvidence.map((outcome) => outcome.gated[config].selectedClauses.length)),
    averageRetrievalMs: average(outcomes.map((outcome) => outcome.gated[config].retrievalMs)),
    averageRerankMs: average(withEvidence.map((outcome) => outcome.gated[config].rerankMs)),
  };
}

async function evaluateSet(name: string, cases: RetrievalCase[], thresholds: GateThresholds): Promise<SetEvaluation> {
  const outcomes: CaseOutcome[] = [];
  for (const testCase of cases) {
    outcomes.push(await evaluateCase(testCase, thresholds));
  }
  const answerable = outcomes.filter((outcome) => outcome.answerable);
  const ranking = Object.fromEntries(RANKING_CONFIGS.map((config) => [config, rankingMetrics(answerable, cases, config)])) as Record<RankingConfig, RankingMetrics>;
  const gate = Object.fromEntries(GATED_CONFIGS.map((config) => [config, gateMetrics(outcomes, config)])) as Record<GatedConfig, GateMetrics>;
  const evidenceRateByKind: SetEvaluation['evidenceRateByKind'] = {};
  for (const outcome of outcomes) {
    const byConfig = (evidenceRateByKind[outcome.kind] ??= Object.fromEntries(GATED_CONFIGS.map((config) => [config, { found: 0, total: 0 }])) as Record<GatedConfig, { found: number; total: number }>);
    for (const config of GATED_CONFIGS) {
      byConfig[config].total += 1;
      byConfig[config].found += outcome.gated[config].status === 'EVIDENCE_FOUND' ? 1 : 0;
    }
  }
  return {
    name,
    caseCount: cases.length,
    answerableCount: answerable.length,
    abstainCount: outcomes.length - answerable.length,
    ranking,
    gate,
    evidenceRateByKind,
    cases: outcomes,
  };
}

export async function runRetrievalEvaluation(
  options: { thresholds?: GateThresholds; includeHoldout?: boolean } = {},
): Promise<RetrievalEvaluation> {
  const thresholds = options.thresholds ?? getGateThresholds();
  await prepareEvaluationDatabase();
  return {
    embeddingModel: getEmbeddingModelName(),
    rerankerModel: rerankerModelName(),
    thresholds,
    calibration: await evaluateSet('Calibration set (used for thresholds and lexicon)', CALIBRATION_CASES, thresholds),
    holdout: options.includeHoldout === false ? null : await evaluateSet('Held-out set (frozen before the lexicon was written)', HOLDOUT_CASES, thresholds),
  };
}
