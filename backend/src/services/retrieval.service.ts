import { ERROR_CODES, RETRIEVAL, type RelevanceDecision } from '../config/constants.js';
import { env } from '../config/env.js';
import { retrieveBm25, type Bm25Match } from '../intelligence/bm25-retriever.js';
import { getEmbeddingModelName } from '../intelligence/embedder.js';
import { extractQueryTerms } from '../intelligence/query-terms.js';
import { describeQueryForLogs, validateQuery } from '../intelligence/query-validator.js';
import { evaluateRelevance, type GateReason, type GateThresholds } from '../intelligence/relevance-gate.js';
import { fuseWithRrf, type FusedMatch } from '../intelligence/rrf.js';
import { VectorRetrievalError, embedQuery, retrieveVectors } from '../intelligence/vector-retriever.js';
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
  bm25ResultCount: number;
  vectorResultCount: number;
  fusedResultCount: number;
  durationMs: number;
  bm25DurationMs: number;
  vectorDurationMs: number;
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

async function waitForQueryEmbedding(embedding: Promise<Float32Array>, requestId: string | undefined): Promise<Float32Array> {
  try {
    return await embedding;
  } catch (error) {
    const reason = error instanceof VectorRetrievalError ? error.reason : 'UNKNOWN';
    logger.error({ requestId, reason, err: error }, 'Query embedding failed');
    throw retrievalUnavailable();
  }
}

function runBm25(query: string, embedding: Promise<Float32Array>): Bm25Match[] {
  try {
    return retrieveBm25(query, RETRIEVAL.CANDIDATE_LIMIT);
  } catch (error) {
    embedding.catch(() => undefined);
    throw error;
  }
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

    const embedding = embedQuery(query);
    const bm25StartedAt = performance.now();
    const bm25 = runBm25(query, embedding);
    const bm25DurationMs = elapsedSince(bm25StartedAt);

    const queryEmbedding = await waitForQueryEmbedding(embedding, options.requestId);
    const vectorStartedAt = performance.now();
    const vector = retrieveVectors(queryEmbedding, RETRIEVAL.CANDIDATE_LIMIT);
    const vectorDurationMs = elapsedSince(vectorStartedAt);

    const fused = fuseWithRrf(bm25, vector, RETRIEVAL.CANDIDATE_LIMIT, RETRIEVAL.RRF_K);
    const rows = new Map(chunkRepository.findEligibleEvidence(fused.map((match) => match.chunkId)).map((row) => [row.chunk_id, row]));
    const candidates = fused.flatMap((match) => {
      const row = rows.get(match.chunkId);
      return row ? [toEvidence(match, row)] : [];
    });

    const gate = evaluateRelevance(extractQueryTerms(query), candidates, thresholds);
    const supported = new Set(gate.supportedChunkIds);
    const results = gate.decision === 'EVIDENCE_FOUND' ? candidates.filter((candidate) => supported.has(candidate.chunkId)).slice(0, limit) : [];
    const durationMs = elapsedSince(startedAt);

    logger.info(
      {
        requestId: options.requestId,
        ...describeQueryForLogs(query),
        durationMs,
        bm25DurationMs,
        vectorDurationMs,
        bm25ResultCount: bm25.length,
        vectorResultCount: vector.length,
        fusedResultCount: candidates.length,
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
        bm25ResultCount: bm25.length,
        vectorResultCount: vector.length,
        fusedResultCount: candidates.length,
        durationMs,
        bm25DurationMs,
        vectorDurationMs,
      },
    };
  },
};
