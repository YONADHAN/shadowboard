import type { ApiSuccessResponse } from '../common/api-response';

export const RETRIEVAL_LIMITS = {
  QUERY_MIN_LENGTH: 3,
  QUERY_MAX_LENGTH: 2000,
  DEFAULT_LIMIT: 8,
  MAX_LIMIT: 20,
} as const;

export type RelevanceDecision = 'EVIDENCE_FOUND' | 'INSUFFICIENT_EVIDENCE';

export type GateReason = 'NO_RESULTS' | 'STRONG_SEMANTIC_MATCH' | 'SEMANTIC_AND_KEYWORD_MATCH' | 'WEAK_EVIDENCE';

export interface RetrievalSearchRequest {
  query: string;
  limit?: number;
}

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

export type RetrievalSearchResponse = ApiSuccessResponse<RetrievalResult>;
