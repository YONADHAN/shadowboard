import { RETRIEVAL } from '../../src/config/constants.js';
import { retrieveBm25 } from '../../src/intelligence/bm25-retriever.js';
import { getEmbeddingModelName } from '../../src/intelligence/embedder.js';
import { aggregateBm25Lists, aggregateVectorLists } from '../../src/intelligence/multi-query-fusion.js';
import { extractQueryTerms } from '../../src/intelligence/query-terms.js';
import type { ExpansionMode } from '../../src/intelligence/query-understanding.js';
import { validateQuery } from '../../src/intelligence/query-validator.js';
import { evaluateRelevanceAcrossVariants, type GateThresholds, type VariantGateInput } from '../../src/intelligence/relevance-gate.js';
import { rerankCandidates, rerankerModelName } from '../../src/intelligence/reranker.js';
import { fuseWithRrf } from '../../src/intelligence/rrf.js';
import { embedQueries, retrieveVectors } from '../../src/intelligence/vector-retriever.js';
import { chunkRepository, type ChunkEvidenceRow } from '../../src/repositories/chunk.repository.js';
import { evidenceService } from '../../src/services/evidence.service.js';
import { getGateThresholds, planQuery } from '../../src/services/retrieval.service.js';
import { average, percentile, recallAt, relevantClausesIn, type RankedClause } from './benchmark-metrics.js';
import type { E2eScenario, ScenarioGroup } from './e2e-scenarios.js';
import { prepareEvaluationDatabase } from './retrieval-evaluation.js';

export type ScenarioOutcome =
  | 'CORRECT_CLAUSE_SELECTED'
  | 'INCORRECT_CLAUSE_SELECTED'
  | 'RELEVANT_RETRIEVED_BUT_REJECTED_BY_GATE'
  | 'RELEVANT_NOT_RETRIEVED'
  | 'CORRECT_ABSTENTION_NO_APPLICABLE_CLAUSE'
  | 'FALSE_EVIDENCE_NO_APPLICABLE_CLAUSE';

export type RelevantClauseLocation =
  | 'SELECTED'
  | 'ACCEPTED_BUT_OMITTED_IN_SELECTION'
  | 'ACCEPTED_BUT_BEYOND_RESULT_LIMIT'
  | 'RETRIEVED_BUT_REJECTED_BY_GATE'
  | 'NOT_RETRIEVED'
  | 'NO_APPLICABLE_CLAUSE';

export interface ClassificationInput {
  answerable: boolean;
  evidenceFound: boolean;
  selectedRelevant: boolean;
  rankedRelevant: boolean;
  supportedRelevant: boolean;
  candidateRelevant: boolean;
}

export function locateRelevantClause(input: ClassificationInput): RelevantClauseLocation {
  if (!input.answerable) {
    return 'NO_APPLICABLE_CLAUSE';
  }
  if (input.selectedRelevant) {
    return 'SELECTED';
  }
  if (input.rankedRelevant) {
    return 'ACCEPTED_BUT_OMITTED_IN_SELECTION';
  }
  if (input.supportedRelevant) {
    return 'ACCEPTED_BUT_BEYOND_RESULT_LIMIT';
  }
  if (input.candidateRelevant) {
    return 'RETRIEVED_BUT_REJECTED_BY_GATE';
  }
  return 'NOT_RETRIEVED';
}

export function classifyScenario(input: ClassificationInput): ScenarioOutcome {
  if (!input.answerable) {
    return input.evidenceFound ? 'FALSE_EVIDENCE_NO_APPLICABLE_CLAUSE' : 'CORRECT_ABSTENTION_NO_APPLICABLE_CLAUSE';
  }
  if (input.evidenceFound) {
    return input.selectedRelevant ? 'CORRECT_CLAUSE_SELECTED' : 'INCORRECT_CLAUSE_SELECTED';
  }
  return input.candidateRelevant ? 'RELEVANT_RETRIEVED_BUT_REJECTED_BY_GATE' : 'RELEVANT_NOT_RETRIEVED';
}

interface TraceRow extends RankedClause {
  chunkId: string;
  content: string;
  sectionTitle: string | null;
}

export interface StageEntry {
  clause: string;
  policy: string;
  relevant: boolean;
  score?: number;
}

export interface ScenarioTrace {
  id: string;
  group: ScenarioGroup;
  input: string;
  query: string;
  expectedClauses: string[];
  expectedEvidence: 'evidence' | 'abstain';
  generatedQueries: { text: string; source: string }[];
  bm25: StageEntry[];
  vector: StageEntry[];
  fused: StageEntry[];
  rerankedOpen: StageEntry[];
  gate: { decision: string; reason: string; supported: StageEntry[]; rejectedTop: (StageEntry & { keywordCoverage: number; distance: number | null })[] };
  reranked: StageEntry[];
  selected: StageEntry[];
  evidenceItems: { evidenceId: string; clause: string; policy: string; relevant: boolean }[];
  duplicateEvidenceClauses: string[];
  actualClauses: string[];
  outcome: ScenarioOutcome;
  relevantClauseLocation: RelevantClauseLocation;
  ranks: { fused: number | null; rerankedOpen: number | null };
  recall: { fusedAt5: number; fusedAt10: number; rerankedAt5: number; rerankedAt10: number; selected: number };
  precisionAt5: { fused: number; reranked: number };
  replayMatchesService: boolean;
  durations: { pipelineMs: number; retrievalMs: number; rerankMs: number };
}

export interface GroupSummary {
  count: number;
  answerable: number;
  recallAt5: number;
  recallAt10: number;
  mrr: number;
  precisionAt5: number;
  gateFalseNegativeRate: number;
  wrongEvidenceRate: number;
  evidenceCoverage: number;
  abstentionAccuracy: number;
  outcomes: Partial<Record<ScenarioOutcome, number>>;
  locations: Partial<Record<RelevantClauseLocation, number>>;
}

export interface E2eEvaluation {
  embeddingModel: string;
  rerankerModel: string | null;
  thresholds: GateThresholds;
  mode: ExpansionMode;
  overall: GroupSummary;
  rerankedOverall: { recallAt5: number; recallAt10: number; mrr: number; precisionAt5: number };
  groups: Partial<Record<ScenarioGroup, GroupSummary>>;
  latency: { pipelineMedianMs: number; pipelineP95Ms: number; retrievalMedianMs: number; retrievalP95Ms: number };
  replayMismatches: string[];
  traces: ScenarioTrace[];
}

function toRows(chunkIds: string[]): TraceRow[] {
  const rows = new Map<string, ChunkEvidenceRow>(chunkRepository.findEligibleEvidence(chunkIds).map((row) => [row.chunk_id, row]));
  return chunkIds.flatMap((chunkId) => {
    const row = rows.get(chunkId);
    return row ? [{ chunkId, policyTitle: row.policy_title, clauseIdentifier: row.clause_identifier, content: row.content, sectionTitle: row.section_title }] : [];
  });
}

function entry(row: RankedClause, expected: string[], score?: number): StageEntry {
  return { clause: row.clauseIdentifier ?? '(none)', policy: row.policyTitle, relevant: relevantClausesIn(row, expected).length > 0, ...(score === undefined ? {} : { score: Math.round(score * 10000) / 10000 }) };
}

function firstRank(rows: RankedClause[], expected: string[]): number | null {
  const index = rows.findIndex((row) => relevantClausesIn(row, expected).length > 0);
  return index >= 0 ? index + 1 : null;
}

function precisionAt5(rows: RankedClause[], expected: string[]): number {
  return rows.slice(0, 5).filter((row) => relevantClausesIn(row, expected).length > 0).length / 5;
}

async function traceScenario(scenario: E2eScenario, mode: ExpansionMode, thresholds: GateThresholds): Promise<ScenarioTrace> {
  const validation = validateQuery(scenario.input);
  if (!validation.valid) {
    throw new Error(`Scenario ${scenario.id} is not a valid query`);
  }
  const query = validation.query;
  const expected = scenario.expectedClauses;
  const plan = planQuery(query, mode);
  const variants = plan.variants.length > 0 ? plan.variants : [{ text: query, source: 'original' as const }];
  const bm25Lists = variants.map((variant) => retrieveBm25(variant.text, RETRIEVAL.CANDIDATE_LIMIT));
  const embeddings = await embedQueries(variants.map((variant) => variant.text));
  const vectorLists = embeddings.map((embedding) => retrieveVectors(embedding, RETRIEVAL.CANDIDATE_LIMIT));
  const bm25 = aggregateBm25Lists(bm25Lists);
  const vector = aggregateVectorLists(vectorLists);
  const fused = fuseWithRrf(bm25, vector, RETRIEVAL.CANDIDATE_LIMIT, RETRIEVAL.RRF_K);
  const fusedRows = toRows(fused.map((match) => match.chunkId));
  const bm25Rows = toRows(bm25.map((match) => match.chunkId));
  const vectorRows = toRows(vector.map((match) => match.chunkId));
  const distanceById = new Map(vector.map((match) => [match.chunkId, match.distance]));
  const rrfById = new Map(fused.map((match) => [match.chunkId, match.rrfScore]));
  const rerankedOpen = (await rerankCandidates(query, fusedRows.slice(0, RETRIEVAL.MAX_LIMIT), RETRIEVAL.MAX_LIMIT)).items;

  const gateInputs: VariantGateInput[] = variants.map((variant, index) => {
    const ranks = new Map((bm25Lists[index] ?? []).map((match) => [match.chunkId, match.rank]));
    const distances = new Map((vectorLists[index] ?? []).map((match) => [match.chunkId, match.distance]));
    return {
      queryTerms: extractQueryTerms(variant.text),
      candidates: fusedRows.map((row) => ({
        chunkId: row.chunkId,
        content: row.content,
        sectionTitle: row.sectionTitle,
        bm25Rank: ranks.get(row.chunkId) ?? null,
        vectorDistance: distances.get(row.chunkId) ?? null,
      })),
    };
  });
  const gate = evaluateRelevanceAcrossVariants(gateInputs, thresholds);
  const supported = new Set(gate.supportedChunkIds);
  const assessments = new Map(gate.assessments.map((assessment) => [assessment.chunkId, assessment]));

  const startedAt = performance.now();
  const bundle = await evidenceService.gather(scenario.input, { thresholds, expansion: mode });
  const pipelineMs = performance.now() - startedAt;
  const evidenceFound = bundle.status === 'EVIDENCE_FOUND';
  const isRelevant = (row: RankedClause) => relevantClausesIn(row, expected).length > 0;
  const answerable = expected.length > 0;
  const classification: ClassificationInput = {
    answerable,
    evidenceFound,
    selectedRelevant: bundle.selected.some(isRelevant),
    rankedRelevant: bundle.ranked.some(isRelevant),
    supportedRelevant: fusedRows.some((row) => supported.has(row.chunkId) && isRelevant(row)),
    candidateRelevant: fusedRows.some(isRelevant),
  };
  const evidenceKeys = bundle.evidence.map((item) => `${item.policyVersionId}|${item.clauseIdentifier ?? ''}`);
  const duplicateEvidenceClauses = [
    ...new Set(bundle.evidence.filter((_, index) => evidenceKeys.indexOf(evidenceKeys[index] ?? '') !== index).map((item) => item.clauseIdentifier ?? '(none)')),
  ];

  return {
    id: scenario.id,
    group: scenario.group,
    input: scenario.input,
    query,
    expectedClauses: expected,
    expectedEvidence: scenario.expectedEvidence,
    generatedQueries: variants.map((variant) => ({ text: variant.text, source: variant.source })),
    bm25: bm25Rows.slice(0, 10).map((row) => entry(row, expected)),
    vector: vectorRows.slice(0, 10).map((row) => entry(row, expected, distanceById.get(row.chunkId))),
    fused: fusedRows.slice(0, 10).map((row) => entry(row, expected, rrfById.get(row.chunkId))),
    rerankedOpen: rerankedOpen.slice(0, 10).map((row) => entry(row, expected, row.rerankScore ?? undefined)),
    gate: {
      decision: gate.decision,
      reason: gate.reason,
      supported: fusedRows.filter((row) => supported.has(row.chunkId)).map((row) => entry(row, expected)),
      rejectedTop: fusedRows
        .slice(0, 10)
        .filter((row) => !supported.has(row.chunkId))
        .map((row) => ({ ...entry(row, expected), keywordCoverage: Math.round((assessments.get(row.chunkId)?.keywordCoverage ?? 0) * 100) / 100, distance: distanceById.get(row.chunkId) ?? null })),
    },
    reranked: bundle.ranked.map((row) => entry(row, expected, row.rerankScore ?? undefined)),
    selected: bundle.selected.map((row) => entry(row, expected)),
    evidenceItems: bundle.evidence.map((item) => ({ evidenceId: item.evidenceId, clause: item.clauseIdentifier ?? '(none)', policy: item.policyTitle, relevant: isRelevant(item) })),
    duplicateEvidenceClauses,
    actualClauses: bundle.evidence.map((item) => item.clauseIdentifier ?? '(none)'),
    outcome: classifyScenario(classification),
    relevantClauseLocation: locateRelevantClause(classification),
    ranks: { fused: firstRank(fusedRows, expected), rerankedOpen: firstRank(rerankedOpen, expected) },
    recall: {
      fusedAt5: recallAt(fusedRows, expected, 5),
      fusedAt10: recallAt(fusedRows, expected, 10),
      rerankedAt5: recallAt(rerankedOpen, expected, 5),
      rerankedAt10: recallAt(rerankedOpen, expected, 10),
      selected: recallAt(bundle.evidence, expected, bundle.evidence.length),
    },
    precisionAt5: { fused: precisionAt5(fusedRows, expected), reranked: precisionAt5(rerankedOpen, expected) },
    replayMatchesService: (gate.decision === 'EVIDENCE_FOUND') === evidenceFound,
    durations: { pipelineMs: Math.round(pipelineMs * 100) / 100, retrievalMs: bundle.retrieval.durationMs, rerankMs: bundle.rerank.durationMs },
  };
}

function count<T extends string>(values: T[]): Partial<Record<T, number>> {
  const result: Partial<Record<T, number>> = {};
  for (const value of values) {
    result[value] = (result[value] ?? 0) + 1;
  }
  return result;
}

export function summariseTraces(traces: ScenarioTrace[]): GroupSummary {
  const answerable = traces.filter((trace) => trace.expectedClauses.length > 0);
  const found = (trace: ScenarioTrace) => trace.outcome === 'CORRECT_CLAUSE_SELECTED' || trace.outcome === 'INCORRECT_CLAUSE_SELECTED' || trace.outcome === 'FALSE_EVIDENCE_NO_APPLICABLE_CLAUSE';
  const answeredWithEvidence = answerable.filter(found);
  return {
    count: traces.length,
    answerable: answerable.length,
    recallAt5: average(answerable.map((trace) => trace.recall.fusedAt5)),
    recallAt10: average(answerable.map((trace) => trace.recall.fusedAt10)),
    mrr: average(answerable.map((trace) => (trace.ranks.fused ? 1 / trace.ranks.fused : 0))),
    precisionAt5: average(answerable.map((trace) => trace.precisionAt5.fused)),
    gateFalseNegativeRate: average(answerable.map((trace) => (found(trace) ? 0 : 1))),
    wrongEvidenceRate: average(answeredWithEvidence.map((trace) => (trace.outcome === 'INCORRECT_CLAUSE_SELECTED' ? 1 : 0))),
    evidenceCoverage: average(answeredWithEvidence.map((trace) => trace.recall.selected)),
    abstentionAccuracy: average(traces.map((trace) => (found(trace) === (trace.expectedEvidence === 'evidence') ? 1 : 0))),
    outcomes: count(traces.map((trace) => trace.outcome)),
    locations: count(traces.map((trace) => trace.relevantClauseLocation)),
  };
}

export async function runE2eEvaluation(scenarios: E2eScenario[], options: { mode?: ExpansionMode; thresholds?: GateThresholds } = {}): Promise<E2eEvaluation> {
  const mode = options.mode ?? 'multi';
  const thresholds = options.thresholds ?? getGateThresholds();
  await prepareEvaluationDatabase();
  const traces: ScenarioTrace[] = [];
  for (const scenario of scenarios) {
    traces.push(await traceScenario(scenario, mode, thresholds));
  }
  const groups: Partial<Record<ScenarioGroup, GroupSummary>> = {};
  for (const group of [...new Set(traces.map((trace) => trace.group))]) {
    groups[group] = summariseTraces(traces.filter((trace) => trace.group === group));
  }
  const answerable = traces.filter((trace) => trace.expectedClauses.length > 0);
  return {
    embeddingModel: getEmbeddingModelName(),
    rerankerModel: rerankerModelName(),
    thresholds,
    mode,
    overall: summariseTraces(traces),
    rerankedOverall: {
      recallAt5: average(answerable.map((trace) => trace.recall.rerankedAt5)),
      recallAt10: average(answerable.map((trace) => trace.recall.rerankedAt10)),
      mrr: average(answerable.map((trace) => (trace.ranks.rerankedOpen ? 1 / trace.ranks.rerankedOpen : 0))),
      precisionAt5: average(answerable.map((trace) => trace.precisionAt5.reranked)),
    },
    groups,
    latency: {
      pipelineMedianMs: percentile(traces.map((trace) => trace.durations.pipelineMs), 0.5),
      pipelineP95Ms: percentile(traces.map((trace) => trace.durations.pipelineMs), 0.95),
      retrievalMedianMs: percentile(traces.map((trace) => trace.durations.retrievalMs), 0.5),
      retrievalP95Ms: percentile(traces.map((trace) => trace.durations.retrievalMs), 0.95),
    },
    replayMismatches: traces.filter((trace) => !trace.replayMatchesService).map((trace) => trace.id),
    traces,
  };
}
