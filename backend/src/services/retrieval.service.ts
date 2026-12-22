import { ERROR_CODES, RETRIEVAL, type RelevanceDecision } from '../config/constants.js';
import { env } from '../config/env.js';
import { retrieveBm25, type Bm25Match } from '../intelligence/bm25-retriever.js';
import { getEmbeddingModelName } from '../intelligence/embedder.js';
import { extractQueryTerms } from '../intelligence/query-terms.js';
import { describeQueryForLogs, validateQuery } from '../intelligence/query-validator.js';
import { aggregateBm25Lists, aggregateVectorLists } from '../intelligence/multi-query-fusion.js';
import { understandQuery, type ExpansionMode, type QueryPlan, type QueryVariant } from '../intelligence/query-understanding.js';
import { evaluateRelevanceAcrossVariants, type GateReason, type GateThresholds } from '../intelligence/relevance-gate.js';
import { fuseWithRrf, type FusedMatch } from '../intelligence/rrf.js';
import { VectorRetrievalError, embedQueries, retrieveVectors, type VectorMatch } from '../intelligence/vector-retriever.js';
import { chunkRepository, type ChunkEvidenceRow } from '../repositories/chunk.repository.js';
import { ApiError } from '../utils/api-error.js';
import { logger } from '../utils/logger.js';

export interface RetrievalEvidence {
  chunkId: string;
  policyId: string;
  policyVersionId: string;
  policyTitle: string;
  policyVersionNumber: number;
  sectionTitle: string | null;
  clauseIdentifier: string | null;
  pageStart: number;
  pageEnd: number;
  content: string;
  bm25Rank: number | null;
  vectorRank: number | null;
  bm25Score: number | null;
  vectorDistance: number | null;
  rrfScore: number;
}

export interface RetrievalMetadata {
  gateReason: GateReason;
  embeddingModel: string;
  rrfK: number;
  candidateLimit: number;
  expansionMode: ExpansionMode;
  queryVariantCount: number;
  bm25ResultCount: number;
  vectorResultCount: number;
  fusedResultCount: number;
  gateRejectedCount: number;
  durationMs: number;
  bm25DurationMs: number;
  embeddingDurationMs: number;
  vectorDurationMs: number;
  queryUnderstandingDurationMs: number;
  fusionDurationMs: number;
  gateDurationMs: number;
}

export interface RetrievalResult {
  status: RelevanceDecision;
  query: string;
  results: RetrievalEvidence[];
  metadata: RetrievalMetadata;
}

export interface RetrievalOptions {
  limit: number;
  requestId?: string;
  thresholds?: GateThresholds;
  expansion?: ExpansionMode;
}

export function getGateThresholds(): GateThresholds {
  return {
    strongDistance: env.RETRIEVAL_STRONG_DISTANCE,
    supportedDistance: env.RETRIEVAL_SUPPORTED_DISTANCE,
    minKeywordCoverage: env.RETRIEVAL_MIN_KEYWORD_COVERAGE,
  };
}

function toEvidence(match: FusedMatch, row: ChunkEvidenceRow): RetrievalEvidence {
  return {
    chunkId: match.chunkId,
    policyId: row.policy_id,
    policyVersionId: row.policy_version_id,
    policyTitle: row.policy_title,
    policyVersionNumber: row.version_number,
    sectionTitle: row.section_title,
    clauseIdentifier: row.clause_identifier,
    pageStart: row.page_start,
    pageEnd: row.page_end,
    content: row.content,
    bm25Rank: match.bm25Rank,
    vectorRank: match.vectorRank,
    bm25Score: match.bm25Score,
    vectorDistance: match.vectorDistance,
    rrfScore: match.rrfScore,
  };
}

function elapsedSince(startedAt: number): number {
  return Math.round((performance.now() - startedAt) * 100) / 100;
}

function retrievalUnavailable(): ApiError {
  return new ApiError(503, ERROR_CODES.RETRIEVAL_UNAVAILABLE, 'Policy search is temporarily unavailable. Please try again shortly.');
}

async function waitForEmbeddings(embeddings: Promise<Float32Array[]>, requestId: string | undefined): Promise<Float32Array[]> {
  try {
    return await embeddings;
  } catch (error) {
    const reason = error instanceof VectorRetrievalError ? error.reason : 'UNKNOWN';
    logger.error({ requestId, reason, err: error }, 'Query embedding failed');
    throw retrievalUnavailable();
  }
}

function runBm25(variants: QueryVariant[], embeddings: Promise<Float32Array[]>, requestId: string | undefined): Bm25Match[][] {
  try {
    return variants.map((variant) => retrieveBm25(variant.text, RETRIEVAL.CANDIDATE_LIMIT));
  } catch (error) {
    embeddings.catch(() => undefined);
    logger.error({ requestId, reason: 'BM25_FAILED', err: error }, 'Keyword retrieval failed');
    throw retrievalUnavailable();
  }
}

function runVectors(embeddings: Float32Array[], requestId: string | undefined): VectorMatch[][] {
  try {
    return embeddings.map((embedding) => retrieveVectors(embedding, RETRIEVAL.CANDIDATE_LIMIT));
  } catch (error) {
    logger.error({ requestId, reason: error instanceof VectorRetrievalError ? error.reason : 'VECTOR_SEARCH_FAILED', err: error }, 'Vector retrieval failed');
    throw retrievalUnavailable();
  }
}

export function planQuery(query: string, expansion: ExpansionMode = env.QUERY_EXPANSION_MODE): QueryPlan {
  return understandQuery(query, { mode: expansion });
}

export const retrievalService = {
  async search(rawQuery: string, options: RetrievalOptions): Promise<RetrievalResult> {
    const validation = validateQuery(rawQuery);
    if (!validation.valid) {
      throw ApiError.badRequest(validation.message, ERROR_CODES.VALIDATION_ERROR);
    }
    const query = validation.query;
    const limit = Math.min(Math.max(1, Math.trunc(options.limit)), RETRIEVAL.MAX_LIMIT);
    const thresholds = options.thresholds ?? getGateThresholds();
    const startedAt = performance.now();
    const plan = planQuery(query, options.expansion);
    const variants = plan.variants.length > 0 ? plan.variants : [{ text: query, source: 'original' as const }];
    const queryUnderstandingDurationMs = elapsedSince(startedAt);

    const embeddingStartedAt = performance.now();
    const embeddingsPromise = embedQueries(variants.map((variant) => variant.text));
    const bm25StartedAt = performance.now();
    const bm25Lists = runBm25(variants, embeddingsPromise, options.requestId);
    const bm25DurationMs = elapsedSince(bm25StartedAt);

    const embeddings = await waitForEmbeddings(embeddingsPromise, options.requestId);
    const embeddingDurationMs = elapsedSince(embeddingStartedAt);
    const vectorStartedAt = performance.now();
    const vectorLists = runVectors(embeddings, options.requestId);
    const vectorDurationMs = elapsedSince(vectorStartedAt);

    const fusionStartedAt = performance.now();
    const bm25 = aggregateBm25Lists(bm25Lists);
    const vector = aggregateVectorLists(vectorLists);
    const fused = fuseWithRrf(bm25, vector, RETRIEVAL.CANDIDATE_LIMIT, RETRIEVAL.RRF_K);
    const rows = new Map(chunkRepository.findEligibleEvidence(fused.map((match) => match.chunkId)).map((row) => [row.chunk_id, row]));
    const candidates = fused.flatMap((match) => {
      const row = rows.get(match.chunkId);
      return row ? [toEvidence(match, row)] : [];
    });
    const fusionDurationMs = elapsedSince(fusionStartedAt);
    const gateStartedAt = performance.now();

    const gate = evaluateRelevanceAcrossVariants(
      variants.map((variant, index) => {
        const bm25Ranks = new Map((bm25Lists[index] ?? []).map((match) => [match.chunkId, match.rank]));
        const distances = new Map((vectorLists[index] ?? []).map((match) => [match.chunkId, match.distance]));
        return {
          queryTerms: extractQueryTerms(variant.text),
          candidates: candidates.map((candidate) => ({
            chunkId: candidate.chunkId,
            content: candidate.content,
            sectionTitle: candidate.sectionTitle,
            bm25Rank: bm25Ranks.get(candidate.chunkId) ?? null,
            vectorDistance: distances.get(candidate.chunkId) ?? null,
          })),
        };
      }),
      thresholds,
    );
    const gateDurationMs = elapsedSince(gateStartedAt);
    const supported = new Set(gate.supportedChunkIds);
    const results = gate.decision === 'EVIDENCE_FOUND' ? candidates.filter((candidate) => supported.has(candidate.chunkId)).slice(0, limit) : [];
    const durationMs = elapsedSince(startedAt);
    const bm25ResultCount = bm25Lists.reduce((total, list) => total + list.length, 0);
    const vectorResultCount = vectorLists.reduce((total, list) => total + list.length, 0);

    logger.info(
      {
        requestId: options.requestId,
        ...describeQueryForLogs(query),
        expansionMode: plan.mode,
        queryVariantCount: variants.length,
        conceptCount: plan.concepts.length,
        durationMs,
        bm25DurationMs,
        embeddingDurationMs,
        vectorDurationMs,
        queryUnderstandingDurationMs,
        fusionDurationMs,
        gateDurationMs,
        bm25ResultCount,
        vectorResultCount,
        uniqueCandidateCount: new Set([...bm25.map((match) => match.chunkId), ...vector.map((match) => match.chunkId)]).size,
        fusedResultCount: candidates.length,
        gateRejectedCount: gate.rejectedCount,
        supportingVariantSources: gate.supportingVariantIndexes.map((index) => variants[index]?.source),
        returnedResultCount: results.length,
        decision: gate.decision,
        gateReason: gate.reason,
        bestVectorDistance: gate.bestVectorDistance,
        bestKeywordCoverage: gate.bestKeywordCoverage,
      },
      'Policy retrieval completed',
    );

    return {
      status: gate.decision,
      query,
      results,
      metadata: {
        gateReason: gate.reason,
        embeddingModel: getEmbeddingModelName(),
        rrfK: RETRIEVAL.RRF_K,
        candidateLimit: RETRIEVAL.CANDIDATE_LIMIT,
        expansionMode: plan.mode,
        queryVariantCount: variants.length,
        bm25ResultCount,
        vectorResultCount,
        fusedResultCount: candidates.length,
        gateRejectedCount: gate.rejectedCount,
        durationMs,
        bm25DurationMs,
        embeddingDurationMs,
        vectorDurationMs,
        queryUnderstandingDurationMs,
        fusionDurationMs,
        gateDurationMs,
      },
    };
  },
};
