import { RETRIEVAL } from '../../src/config/constants.js';
import { env } from '../../src/config/env.js';
import { getDatabase } from '../../src/database/connection.js';
import { retrieveBm25, type Bm25Match } from '../../src/intelligence/bm25-retriever.js';
import { embedder, getActiveEmbeddingProfile, getEmbeddingDimensions, getEmbeddingModelName } from '../../src/intelligence/embedder.js';
import type { EmbeddingModelProfile } from '../../src/intelligence/embedding-models.js';
import { aggregateBm25Lists, aggregateVectorLists } from '../../src/intelligence/multi-query-fusion.js';
import { extractQueryTerms } from '../../src/intelligence/query-terms.js';
import { validateQuery } from '../../src/intelligence/query-validator.js';
import type { ExpansionMode } from '../../src/intelligence/query-understanding.js';
import { evaluateRelevanceAcrossVariants, type GateThresholds, type VariantGateInput } from '../../src/intelligence/relevance-gate.js';
import { rerankCandidates, rerankerModelName } from '../../src/intelligence/reranker.js';
import { fuseWithRrf } from '../../src/intelligence/rrf.js';
import { embedQueries, retrieveVectors, type VectorMatch } from '../../src/intelligence/vector-retriever.js';
import { chunkRepository, type ChunkEvidenceRow } from '../../src/repositories/chunk.repository.js';
import { evidenceService } from '../../src/services/evidence.service.js';
import { getGateThresholds, planQuery, retrievalService } from '../../src/services/retrieval.service.js';
import { NARRATIVE_CATEGORIES, type BenchmarkCase, type BenchmarkCategory, type BenchmarkSplit } from './benchmark-dataset.js';
import {
  average,
  datasetFingerprint,
  fingerprint,
  groupByCategory,
  percentile,
  recallAt,
  relevantClausesIn,
  rocAuc,
  summariseGate,
  summariseRanking,
  type GateCaseOutcome,
  type GateSummary,
  type RankedClause,
  type RankingSummary,
} from './benchmark-metrics.js';
import { prepareEvaluationDatabase } from './retrieval-evaluation.js';

export const BENCHMARK_MODES: ExpansionMode[] = ['off', 'multi'];
export const RANKING_KEYS = [
  'bm25-off',
  'bm25-multi',
  'vector-off',
  'vector-multi',
  'hybrid-off',
  'hybrid-multi',
  'hybrid-off+rerank',
  'hybrid-multi+rerank',
] as const;
export type RankingKey = (typeof RANKING_KEYS)[number];

interface RankedRow extends RankedClause {
  chunkId: string;
  content: string;
  sectionTitle: string | null;
}

interface ModeCapture {
  gateInputs: VariantGateInput[];
  bestVectorDistance: number | null;
  firstRelevantVectorDistance: number | null;
  candidateRecall: number;
  serviceDecision: string;
  serviceSupported: string[];
  retrievalMs: number;
  embeddingMs: number;
  pipelineMs: number;
  rerankMs: number;
  gated: { evidenceFound: boolean; selectedClauses: string[]; hasRelevantEvidence: boolean; evidenceRecall: number };
}

export interface CaseRecord {
  id: string;
  category: BenchmarkCategory;
  split: BenchmarkSplit;
  answerable: boolean;
  firstRelevantRank: Record<RankingKey, number | null>;
  modes: Record<string, Omit<ModeCapture, 'gateInputs' | 'serviceSupported'> & { serviceSupportedCount: number }>;
}

interface CaseCapture {
  testCase: BenchmarkCase;
  rankings: Record<RankingKey, RankedRow[]>;
  modes: Record<string, ModeCapture>;
}

export interface SplitResult {
  split: BenchmarkSplit;
  caseCount: number;
  ranking: Record<RankingKey, RankingSummary>;
  rankingByCategory: Record<RankingKey, Partial<Record<BenchmarkCategory, RankingSummary>>>;
  rankingNarrative: Record<RankingKey, RankingSummary>;
  gate: Record<string, GateSummary>;
  evidenceRateByCategory: Record<string, Partial<Record<BenchmarkCategory, { found: number; total: number }>>>;
  separation: Record<string, { bestDistanceAuc: number | null; answerableMedian: number | null; abstainMedian: number | null }>;
  latency: Record<string, { retrievalMedianMs: number; retrievalP95Ms: number; pipelineMedianMs: number; pipelineP95Ms: number; rerankMedianMs: number }>;
  rerankLatency: { medianMs: number; p95Ms: number };
}

export interface CalibrationResult {
  objective: string;
  mode: ExpansionMode;
  grid: { strongValues: number[]; supportedValues: number[]; minKeywordCoverage: number };
  production: GateThresholds;
  chosen: GateThresholds;
  dev: { production: GateSummary; calibrated: GateSummary };
  test: { production: GateSummary; calibrated: GateSummary };
}

export interface PerformanceResult {
  loadMs: number | null;
  coldFirstEmbeddingMs: number | null;
  embedderFirstCallMs: number;
  warmQueryMedianMs: number;
  warmQueryP95Ms: number;
  warmQueryCpuMsPerQuery: number;
  passageThroughputPerSecond: number;
  passageCount: number;
  reindexMs: number;
  rssBaselineMb: number;
  rssAfterEmbeddingMb: number;
  rssPeakMb: number;
  vectorIndexBytes: number;
}

export interface ModelRunResult {
  status: 'COMPLETED';
  model: string;
  profile: EmbeddingModelProfile;
  dimensions: number;
  rerankerModel: string | null;
  thresholds: GateThresholds;
  datasetFingerprint: string;
  chunkFingerprint: string;
  chunkCount: number;
  consistency: { checked: number; mismatches: string[] };
  performance: PerformanceResult | null;
  splits: Record<BenchmarkSplit, SplitResult>;
  calibration: CalibrationResult | null;
  cases: CaseRecord[];
}

export interface ModelRunOptions {
  cases: BenchmarkCase[];
  measurePerformance: boolean;
  calibrate: boolean;
}

function megabytes(bytes: number): number {
  return Math.round((bytes / 1024 / 1024) * 10) / 10;
}

function rss(): number {
  return megabytes(process.memoryUsage().rss);
}

function median(values: number[]): number {
  return percentile(values, 0.5);
}

function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function assertIsolatedDatabase(): void {
  if (env.DATABASE_PATH !== ':memory:') {
    throw new Error('Embedding benchmarks must run with DATABASE_PATH=:memory: so the production index is never touched');
  }
}

function verifyIndexIdentity(): { chunkFingerprint: string; chunkCount: number } {
  const db = getDatabase();
  const metadata = db.prepare('SELECT model, dimensions FROM vector_index_metadata WHERE id = 1').get() as
    | { model: string; dimensions: number }
    | undefined;
  if (!metadata || metadata.model !== getEmbeddingModelName() || metadata.dimensions !== getEmbeddingDimensions()) {
    throw new Error('The benchmark vector index does not belong to the configured embedding model');
  }
  const models = db.prepare('SELECT DISTINCT embedding_model AS model FROM policy_chunks').all() as { model: string }[];
  if (models.length !== 1 || models[0]?.model !== getEmbeddingModelName()) {
    throw new Error('The benchmark index contains embeddings from more than one model');
  }
  const lengths = db.prepare('SELECT DISTINCT length(embedding) AS bytes FROM policy_chunks').all() as { bytes: number }[];
  if (lengths.length !== 1 || lengths[0]?.bytes !== getEmbeddingDimensions() * 4) {
    throw new Error('The benchmark index contains embeddings with unexpected dimensions');
  }
  const chunks = db
    .prepare(
      `SELECT p.title AS title, v.version_number AS version, c.chunk_index AS chunkIndex, c.clause_identifier AS clause, c.content AS content
       FROM policy_chunks c JOIN policies p ON p.id = c.policy_id JOIN policy_versions v ON v.id = c.policy_version_id
       ORDER BY p.title, v.version_number, c.chunk_index`,
    )
    .all();
  return { chunkFingerprint: fingerprint(chunks), chunkCount: chunks.length };
}

function passageTexts(): string[] {
  const rows = getDatabase().prepare('SELECT section_title AS sectionTitle, content FROM policy_chunks ORDER BY chunk_index').all() as {
    sectionTitle: string | null;
    content: string;
  }[];
  return rows.map((row) => (row.sectionTitle ? `${row.sectionTitle}\n${row.content}` : row.content));
}

async function measureModelLoad(): Promise<{ loadMs: number; coldFirstEmbeddingMs: number }> {
  const transformers = await import('@huggingface/transformers');
  transformers.env.cacheDir = env.EMBEDDING_CACHE_DIR;
  const profile = getActiveEmbeddingProfile();
  const loadStartedAt = performance.now();
  const extractor = await transformers.pipeline('feature-extraction', env.EMBEDDING_MODEL, { dtype: 'fp32' });
  const loadMs = performance.now() - loadStartedAt;
  const inferenceStartedAt = performance.now();
  await extractor(['A colleague let a contractor use his login.'], { pooling: profile.pooling, normalize: profile.normalize });
  const coldFirstEmbeddingMs = performance.now() - inferenceStartedAt;
  await extractor.dispose();
  return { loadMs: round(loadMs), coldFirstEmbeddingMs: round(coldFirstEmbeddingMs) };
}

function toRows(chunkIds: string[]): RankedRow[] {
  const rows = new Map<string, ChunkEvidenceRow>(chunkRepository.findEligibleEvidence(chunkIds).map((row) => [row.chunk_id, row]));
  return chunkIds.flatMap((chunkId) => {
    const row = rows.get(chunkId);
    return row
      ? [{ chunkId, policyTitle: row.policy_title, clauseIdentifier: row.clause_identifier, content: row.content, sectionTitle: row.section_title }]
      : [];
  });
}

function gateDecision(inputs: VariantGateInput[], thresholds: GateThresholds): { evidenceFound: boolean; supported: string[] } {
  const result = evaluateRelevanceAcrossVariants(inputs, thresholds);
  return { evidenceFound: result.decision === 'EVIDENCE_FOUND', supported: result.supportedChunkIds };
}

async function captureCase(testCase: BenchmarkCase, thresholds: GateThresholds): Promise<CaseCapture> {
  const rankings = {} as Record<RankingKey, RankedRow[]>;
  const modes: Record<string, ModeCapture> = {};
  const validation = validateQuery(testCase.query);
  if (!validation.valid) {
    throw new Error(`Benchmark query ${testCase.id} is not a valid retrieval query`);
  }
  const query = validation.query;
  for (const mode of BENCHMARK_MODES) {
    const plan = planQuery(query, mode);
    const variants = plan.variants.length > 0 ? plan.variants : [{ text: query, source: 'original' as const }];
    const bm25Lists: Bm25Match[][] = variants.map((variant) => retrieveBm25(variant.text, RETRIEVAL.CANDIDATE_LIMIT));
    const embeddings = await embedQueries(variants.map((variant) => variant.text));
    const vectorLists: VectorMatch[][] = embeddings.map((embedding) => retrieveVectors(embedding, RETRIEVAL.CANDIDATE_LIMIT));
    const bm25 = aggregateBm25Lists(bm25Lists);
    const vector = aggregateVectorLists(vectorLists);
    const fused = fuseWithRrf(bm25, vector, RETRIEVAL.CANDIDATE_LIMIT, RETRIEVAL.RRF_K);
    const hybridRows = toRows(fused.map((match) => match.chunkId));
    rankings[`bm25-${mode}` as RankingKey] = toRows(bm25.map((match) => match.chunkId));
    const vectorRows = toRows(vector.map((match) => match.chunkId));
    rankings[`vector-${mode}` as RankingKey] = vectorRows;
    rankings[`hybrid-${mode}` as RankingKey] = hybridRows;
    const reranked = await rerankCandidates(query, hybridRows.slice(0, RETRIEVAL.MAX_LIMIT), RETRIEVAL.MAX_LIMIT);
    rankings[`hybrid-${mode}+rerank` as RankingKey] = reranked.items;

    const gateInputs: VariantGateInput[] = variants.map((variant, index) => {
      const bm25Ranks = new Map((bm25Lists[index] ?? []).map((match) => [match.chunkId, match.rank]));
      const distances = new Map((vectorLists[index] ?? []).map((match) => [match.chunkId, match.distance]));
      return {
        queryTerms: extractQueryTerms(variant.text),
        candidates: hybridRows.map((row) => ({
          chunkId: row.chunkId,
          content: row.content,
          sectionTitle: row.sectionTitle,
          bm25Rank: bm25Ranks.get(row.chunkId) ?? null,
          vectorDistance: distances.get(row.chunkId) ?? null,
        })),
      };
    });
    const distanceById = new Map(vector.map((match) => [match.chunkId, match.distance]));
    const firstRelevantVector = vectorRows.find((row) => relevantClausesIn(row, testCase.relevantClauses).length > 0);

    const service = await retrievalService.search(testCase.query, { limit: RETRIEVAL.CANDIDATE_LIMIT, thresholds, expansion: mode });
    const pipelineStartedAt = performance.now();
    const bundle = await evidenceService.gather(testCase.query, { thresholds, expansion: mode });
    const pipelineMs = performance.now() - pipelineStartedAt;

    modes[mode] = {
      gateInputs,
      bestVectorDistance: vector[0]?.distance ?? null,
      firstRelevantVectorDistance: firstRelevantVector ? (distanceById.get(firstRelevantVector.chunkId) ?? null) : null,
      candidateRecall: recallAt(hybridRows, testCase.relevantClauses, RETRIEVAL.CANDIDATE_LIMIT),
      serviceDecision: service.status,
      serviceSupported: service.results.map((result) => result.chunkId),
      retrievalMs: round(service.metadata.durationMs),
      embeddingMs: round(service.metadata.embeddingDurationMs),
      pipelineMs: round(pipelineMs),
      rerankMs: round(reranked.durationMs),
      gated: {
        evidenceFound: bundle.status === 'EVIDENCE_FOUND',
        selectedClauses: bundle.selected.map((item) => item.clauseIdentifier ?? '(none)'),
        hasRelevantEvidence: bundle.selected.some((item) => relevantClausesIn(item, testCase.relevantClauses).length > 0),
        evidenceRecall: recallAt(bundle.selected, testCase.relevantClauses, bundle.selected.length),
      },
    };
  }
  return { testCase, rankings, modes };
}

function checkConsistency(captures: CaseCapture[], thresholds: GateThresholds): { checked: number; mismatches: string[] } {
  const mismatches: string[] = [];
  let checked = 0;
  for (const capture of captures) {
    for (const mode of BENCHMARK_MODES) {
      const modeCapture = capture.modes[mode];
      if (!modeCapture) {
        continue;
      }
      checked += 1;
      const replay = gateDecision(modeCapture.gateInputs, thresholds);
      const serviceFound = modeCapture.serviceDecision === 'EVIDENCE_FOUND';
      const replaySupported = new Set(replay.supported);
      const sameSupport = modeCapture.serviceSupported.every((chunkId) => replaySupported.has(chunkId));
      if (replay.evidenceFound !== serviceFound || (serviceFound && !sameSupport)) {
        mismatches.push(`${capture.testCase.id}:${mode}`);
      }
    }
  }
  return { checked, mismatches };
}

function gateOutcomesFor(captures: CaseCapture[], mode: ExpansionMode): GateCaseOutcome[] {
  return captures.flatMap((capture) => {
    const modeCapture = capture.modes[mode];
    return modeCapture
      ? [
          {
            answerable: capture.testCase.relevantClauses.length > 0,
            evidenceFound: modeCapture.gated.evidenceFound,
            hasRelevantEvidence: modeCapture.gated.hasRelevantEvidence,
            evidenceRecall: modeCapture.gated.evidenceRecall,
            candidateRecall: modeCapture.candidateRecall,
          },
        ]
      : [];
  });
}

function summariseSplit(split: BenchmarkSplit, captures: CaseCapture[]): SplitResult {
  const entriesFor = (key: RankingKey, subset: CaseCapture[]) =>
    subset.map((capture) => ({ results: capture.rankings[key], relevantClauses: capture.testCase.relevantClauses }));
  const ranking = {} as Record<RankingKey, RankingSummary>;
  const rankingByCategory = {} as Record<RankingKey, Partial<Record<BenchmarkCategory, RankingSummary>>>;
  const rankingNarrative = {} as Record<RankingKey, RankingSummary>;
  const byCategory = groupByCategory(captures.map((capture) => ({ category: capture.testCase.category, capture })));
  for (const key of RANKING_KEYS) {
    ranking[key] = summariseRanking(entriesFor(key, captures));
    rankingNarrative[key] = summariseRanking(entriesFor(key, captures.filter((capture) => NARRATIVE_CATEGORIES.includes(capture.testCase.category))));
    const perCategory: Partial<Record<BenchmarkCategory, RankingSummary>> = {};
    for (const [category, items] of byCategory) {
      const summary = summariseRanking(entriesFor(key, items.map((item) => item.capture)));
      if (summary.count > 0) {
        perCategory[category] = summary;
      }
    }
    rankingByCategory[key] = perCategory;
  }
  const gate: Record<string, GateSummary> = {};
  const evidenceRateByCategory: SplitResult['evidenceRateByCategory'] = {};
  const separation: SplitResult['separation'] = {};
  const latency: SplitResult['latency'] = {};
  for (const mode of BENCHMARK_MODES) {
    gate[mode] = summariseGate(gateOutcomesFor(captures, mode));
    const rates: Partial<Record<BenchmarkCategory, { found: number; total: number }>> = {};
    for (const capture of captures) {
      const entry = (rates[capture.testCase.category] ??= { found: 0, total: 0 });
      entry.total += 1;
      entry.found += capture.modes[mode]?.gated.evidenceFound ? 1 : 0;
    }
    evidenceRateByCategory[mode] = rates;
    const best = (answerable: boolean) =>
      captures
        .filter((capture) => (capture.testCase.relevantClauses.length > 0) === answerable)
        .map((capture) => capture.modes[mode]?.bestVectorDistance)
        .filter((distance): distance is number => typeof distance === 'number');
    const answerableDistances = best(true);
    const abstainDistances = best(false);
    const auc = rocAuc(abstainDistances, answerableDistances);
    separation[mode] = {
      bestDistanceAuc: auc === null ? null : round(auc, 4),
      answerableMedian: answerableDistances.length > 0 ? round(median(answerableDistances), 4) : null,
      abstainMedian: abstainDistances.length > 0 ? round(median(abstainDistances), 4) : null,
    };
    const modeValues = captures.flatMap((capture) => (capture.modes[mode] ? [capture.modes[mode]] : []));
    latency[mode] = {
      retrievalMedianMs: round(median(modeValues.map((value) => value.retrievalMs))),
      retrievalP95Ms: round(percentile(modeValues.map((value) => value.retrievalMs), 0.95)),
      pipelineMedianMs: round(median(modeValues.map((value) => value.pipelineMs))),
      pipelineP95Ms: round(percentile(modeValues.map((value) => value.pipelineMs), 0.95)),
      rerankMedianMs: round(median(modeValues.map((value) => value.rerankMs))),
    };
  }
  const rerankValues = captures.flatMap((capture) => BENCHMARK_MODES.map((mode) => capture.modes[mode]?.rerankMs ?? 0));
  return {
    split,
    caseCount: captures.length,
    ranking,
    rankingByCategory,
    rankingNarrative,
    gate,
    evidenceRateByCategory,
    separation,
    latency,
    rerankLatency: { medianMs: round(median(rerankValues)), p95Ms: round(percentile(rerankValues, 0.95)) },
  };
}

function replayGate(captures: CaseCapture[], mode: ExpansionMode, thresholds: GateThresholds): { evidenceFound: boolean; answerable: boolean }[] {
  return captures.flatMap((capture) => {
    const modeCapture = capture.modes[mode];
    return modeCapture
      ? [{ evidenceFound: gateDecision(modeCapture.gateInputs, thresholds).evidenceFound, answerable: capture.testCase.relevantClauses.length > 0 }]
      : [];
  });
}

function balancedAccuracy(outcomes: { evidenceFound: boolean; answerable: boolean }[]): { score: number; falsePositiveRate: number } {
  const answerable = outcomes.filter((outcome) => outcome.answerable);
  const abstain = outcomes.filter((outcome) => !outcome.answerable);
  const truePositiveRate = average(answerable.map((outcome) => (outcome.evidenceFound ? 1 : 0)));
  const falsePositiveRate = average(abstain.map((outcome) => (outcome.evidenceFound ? 1 : 0)));
  return { score: (truePositiveRate + (1 - falsePositiveRate)) / 2, falsePositiveRate };
}

function quantileGrid(values: number[]): number[] {
  const grid = new Set<number>();
  for (let step = 1; step <= 19; step += 1) {
    grid.add(round(percentile(values, step / 20), 4));
  }
  return [...grid].sort((left, right) => left - right);
}

async function gatedSummary(captures: CaseCapture[], mode: ExpansionMode, thresholds: GateThresholds): Promise<GateSummary> {
  const outcomes: GateCaseOutcome[] = [];
  for (const capture of captures) {
    const bundle = await evidenceService.gather(capture.testCase.query, { thresholds, expansion: mode });
    outcomes.push({
      answerable: capture.testCase.relevantClauses.length > 0,
      evidenceFound: bundle.status === 'EVIDENCE_FOUND',
      hasRelevantEvidence: bundle.selected.some((item) => relevantClausesIn(item, capture.testCase.relevantClauses).length > 0),
      evidenceRecall: recallAt(bundle.selected, capture.testCase.relevantClauses, bundle.selected.length),
      candidateRecall: capture.modes[mode]?.candidateRecall ?? 0,
    });
  }
  return summariseGate(outcomes);
}

async function calibrateOnDev(dev: CaseCapture[], test: CaseCapture[], production: GateThresholds): Promise<CalibrationResult> {
  const mode: ExpansionMode = 'multi';
  const distances = dev.flatMap((capture) =>
    (capture.modes[mode]?.gateInputs ?? []).flatMap((input) =>
      input.candidates.map((candidate) => candidate.vectorDistance).filter((distance): distance is number => distance !== null),
    ),
  );
  const values = quantileGrid(distances);
  let chosen = production;
  let best = balancedAccuracy(replayGate(dev, mode, production));
  for (const strongDistance of values) {
    for (const supportedDistance of values) {
      if (supportedDistance < strongDistance) {
        continue;
      }
      const thresholds = { strongDistance, supportedDistance, minKeywordCoverage: production.minKeywordCoverage };
      const candidate = balancedAccuracy(replayGate(dev, mode, thresholds));
      if (candidate.score > best.score + 1e-9 || (Math.abs(candidate.score - best.score) <= 1e-9 && candidate.falsePositiveRate < best.falsePositiveRate)) {
        best = candidate;
        chosen = thresholds;
      }
    }
  }
  return {
    objective: 'maximise balanced accuracy (evidence on answerable, abstain on unanswerable) on the dev split; ties prefer fewer false positives',
    mode,
    grid: { strongValues: values, supportedValues: values, minKeywordCoverage: production.minKeywordCoverage },
    production,
    chosen,
    dev: { production: summariseGate(gateOutcomesFor(dev, mode)), calibrated: await gatedSummary(dev, mode, chosen) },
    test: { production: summariseGate(gateOutcomesFor(test, mode)), calibrated: await gatedSummary(test, mode, chosen) },
  };
}

async function measureQueryLatency(cases: BenchmarkCase[]): Promise<{ median: number; p95: number; cpuPerQuery: number }> {
  const durations: number[] = [];
  const cpuStart = process.cpuUsage();
  for (const testCase of cases) {
    const startedAt = performance.now();
    await embedder.embedTexts([testCase.query], 'query');
    durations.push(performance.now() - startedAt);
  }
  const cpu = process.cpuUsage(cpuStart);
  return { median: round(median(durations)), p95: round(percentile(durations, 0.95)), cpuPerQuery: round((cpu.user + cpu.system) / 1000 / cases.length) };
}

export async function runModelBenchmark(options: ModelRunOptions): Promise<ModelRunResult> {
  assertIsolatedDatabase();
  const thresholds = getGateThresholds();
  const rssBaselineMb = rss();
  let peak = rssBaselineMb;
  const trackPeak = () => {
    peak = Math.max(peak, rss());
  };
  const local = env.EMBEDDING_PROVIDER === 'local';
  const load = options.measurePerformance && local ? await measureModelLoad() : null;
  trackPeak();
  const firstCallStartedAt = performance.now();
  await embedder.embedTexts(['warm up'], 'query');
  const embedderFirstCallMs = round(performance.now() - firstCallStartedAt);

  const reindexStartedAt = performance.now();
  await prepareEvaluationDatabase();
  const reindexMs = round(performance.now() - reindexStartedAt);
  const identity = verifyIndexIdentity();
  trackPeak();

  let performanceResult: PerformanceResult | null = null;
  if (options.measurePerformance) {
    const latency = await measureQueryLatency(options.cases);
    const passages = passageTexts();
    const throughputStartedAt = performance.now();
    await embedder.embedTexts(passages);
    const throughputSeconds = (performance.now() - throughputStartedAt) / 1000;
    trackPeak();
    performanceResult = {
      loadMs: load?.loadMs ?? null,
      coldFirstEmbeddingMs: load?.coldFirstEmbeddingMs ?? null,
      embedderFirstCallMs,
      warmQueryMedianMs: latency.median,
      warmQueryP95Ms: latency.p95,
      warmQueryCpuMsPerQuery: latency.cpuPerQuery,
      passageThroughputPerSecond: round(passages.length / throughputSeconds, 1),
      passageCount: passages.length,
      reindexMs,
      rssBaselineMb,
      rssAfterEmbeddingMb: rss(),
      rssPeakMb: peak,
      vectorIndexBytes: identity.chunkCount * getEmbeddingDimensions() * 4,
    };
  }

  const captures: CaseCapture[] = [];
  for (const testCase of options.cases) {
    captures.push(await captureCase(testCase, thresholds));
    trackPeak();
  }
  if (performanceResult) {
    performanceResult.rssPeakMb = peak;
  }
  const dev = captures.filter((capture) => capture.testCase.split === 'dev');
  const test = captures.filter((capture) => capture.testCase.split === 'test');
  const cases: CaseRecord[] = captures.map((capture) => {
    const firstRelevantRank = {} as Record<RankingKey, number | null>;
    for (const key of RANKING_KEYS) {
      const index = capture.rankings[key].findIndex((row) => relevantClausesIn(row, capture.testCase.relevantClauses).length > 0);
      firstRelevantRank[key] = index >= 0 ? index + 1 : null;
    }
    const modes: CaseRecord['modes'] = {};
    for (const [mode, value] of Object.entries(capture.modes)) {
      modes[mode] = {
        bestVectorDistance: value.bestVectorDistance,
        firstRelevantVectorDistance: value.firstRelevantVectorDistance,
        candidateRecall: value.candidateRecall,
        serviceDecision: value.serviceDecision,
        serviceSupportedCount: value.serviceSupported.length,
        retrievalMs: value.retrievalMs,
        embeddingMs: value.embeddingMs,
        pipelineMs: value.pipelineMs,
        rerankMs: value.rerankMs,
        gated: value.gated,
      };
    }
    return {
      id: capture.testCase.id,
      category: capture.testCase.category,
      split: capture.testCase.split,
      answerable: capture.testCase.relevantClauses.length > 0,
      firstRelevantRank,
      modes,
    };
  });
  return {
    status: 'COMPLETED',
    model: getEmbeddingModelName(),
    profile: getActiveEmbeddingProfile(),
    dimensions: getEmbeddingDimensions(),
    rerankerModel: rerankerModelName(),
    thresholds,
    datasetFingerprint: datasetFingerprint(options.cases),
    chunkFingerprint: identity.chunkFingerprint,
    chunkCount: identity.chunkCount,
    consistency: checkConsistency(captures, thresholds),
    performance: performanceResult,
    splits: { dev: summariseSplit('dev', dev), test: summariseSplit('test', test) },
    calibration: options.calibrate && dev.length > 0 ? await calibrateOnDev(dev, test, thresholds) : null,
    cases,
  };
}

