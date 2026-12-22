import { EVIDENCE_SELECTION, type RelevanceDecision } from '../config/constants.js';
import { selectEvidence, type SelectionResult } from '../intelligence/evidence-selector.js';
import { rerankCandidates, type RerankStatus } from '../intelligence/reranker.js';
import type { GateReason, GateThresholds } from '../intelligence/relevance-gate.js';
import { retrievalService, type RetrievalEvidence, type RetrievalMetadata } from './retrieval.service.js';

export type RankedEvidence = RetrievalEvidence & { rerankScore: number | null };
export type SelectedEvidence = SelectionResult<RankedEvidence>['selected'][number];

export interface EvidenceBundle {
  status: RelevanceDecision;
  query: string;
  gateReason: GateReason;
  retrieval: RetrievalMetadata;
  rerank: { status: RerankStatus; model: string | null; durationMs: number; candidateCount: number };
  ranked: RankedEvidence[];
  selected: SelectedEvidence[];
  skipped: SelectionResult<RankedEvidence>['skipped'];
  totalTokens: number;
}

export interface EvidenceOptions {
  requestId?: string;
  thresholds?: GateThresholds;
}

export const evidenceService = {
  async gather(rawQuery: string, options: EvidenceOptions = {}): Promise<EvidenceBundle> {
    const retrieval = await retrievalService.search(rawQuery, {
      limit: EVIDENCE_SELECTION.RERANK_CANDIDATE_LIMIT,
      requestId: options.requestId,
      thresholds: options.thresholds,
    });
    if (retrieval.status !== 'EVIDENCE_FOUND' || retrieval.results.length === 0) {
      return {
        status: 'INSUFFICIENT_EVIDENCE',
        query: retrieval.query,
        gateReason: retrieval.metadata.gateReason,
        retrieval: retrieval.metadata,
        rerank: { status: 'SKIPPED', model: null, durationMs: 0, candidateCount: 0 },
        ranked: [],
        selected: [],
        skipped: [],
        totalTokens: 0,
      };
    }
    const reranked = await rerankCandidates(retrieval.query, retrieval.results, EVIDENCE_SELECTION.RERANK_CANDIDATE_LIMIT);
    const selection = selectEvidence(reranked.items, {
      maxItems: EVIDENCE_SELECTION.MAX_ITEMS,
      tokenBudget: EVIDENCE_SELECTION.TOKEN_BUDGET,
      nearDuplicateSimilarity: EVIDENCE_SELECTION.NEAR_DUPLICATE_SIMILARITY,
    });
    return {
      status: 'EVIDENCE_FOUND',
      query: retrieval.query,
      gateReason: retrieval.metadata.gateReason,
      retrieval: retrieval.metadata,
      rerank: { status: reranked.status, model: reranked.model, durationMs: reranked.durationMs, candidateCount: retrieval.results.length },
      ranked: reranked.items,
      selected: selection.selected,
      skipped: selection.skipped,
      totalTokens: selection.totalTokens,
    };
  },
};
