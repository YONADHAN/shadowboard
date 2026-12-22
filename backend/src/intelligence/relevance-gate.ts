import type { RelevanceDecision } from '../config/constants.js';
import { keywordCoverage } from './query-terms.js';

export interface GateThresholds {
  strongDistance: number;
  supportedDistance: number;
  minKeywordCoverage: number;
}

export interface GateCandidate {
  chunkId: string;
  content: string;
  sectionTitle: string | null;
  bm25Rank: number | null;
  vectorDistance: number | null;
}

export type GateReason = 'NO_RESULTS' | 'STRONG_SEMANTIC_MATCH' | 'SEMANTIC_AND_KEYWORD_MATCH' | 'WEAK_EVIDENCE';

export interface CandidateAssessment {
  chunkId: string;
  keywordCoverage: number;
  strongSemantic: boolean;
  semanticSupport: boolean;
  keywordSupport: boolean;
  supported: boolean;
}

export interface GateResult {
  decision: RelevanceDecision;
  reason: GateReason;
  supportedChunkIds: string[];
  assessments: CandidateAssessment[];
  bestVectorDistance: number | null;
  bestKeywordCoverage: number;
}

function assess(candidate: GateCandidate, queryTerms: string[], thresholds: GateThresholds): CandidateAssessment {
  const coverage = keywordCoverage(queryTerms, `${candidate.sectionTitle ?? ''} ${candidate.content}`);
  const distance = candidate.vectorDistance;
  const strongSemantic = distance !== null && distance <= thresholds.strongDistance;
  const semanticSupport = distance !== null && distance <= thresholds.supportedDistance;
  const keywordSupport = candidate.bm25Rank !== null && coverage >= thresholds.minKeywordCoverage;
  return {
    chunkId: candidate.chunkId,
    keywordCoverage: coverage,
    strongSemantic,
    semanticSupport,
    keywordSupport,
    supported: strongSemantic || (semanticSupport && keywordSupport),
  };
}

export function evaluateRelevance(queryTerms: string[], candidates: GateCandidate[], thresholds: GateThresholds): GateResult {
  const assessments = candidates.map((candidate) => assess(candidate, queryTerms, thresholds));
  const distances = candidates.map((candidate) => candidate.vectorDistance).filter((distance): distance is number => distance !== null);
  const bestVectorDistance = distances.length > 0 ? Math.min(...distances) : null;
  const bestKeywordCoverage = assessments.reduce((best, assessment) => Math.max(best, assessment.keywordCoverage), 0);
  const supported = assessments.filter((assessment) => assessment.supported);

  let reason: GateReason = 'WEAK_EVIDENCE';
  if (candidates.length === 0) {
    reason = 'NO_RESULTS';
  } else if (supported.some((assessment) => assessment.strongSemantic)) {
    reason = 'STRONG_SEMANTIC_MATCH';
  } else if (supported.length > 0) {
    reason = 'SEMANTIC_AND_KEYWORD_MATCH';
  }

  return {
    decision: supported.length > 0 ? 'EVIDENCE_FOUND' : 'INSUFFICIENT_EVIDENCE',
    reason,
    supportedChunkIds: supported.map((assessment) => assessment.chunkId),
    assessments,
    bestVectorDistance,
    bestKeywordCoverage,
  };
}

export interface VariantGateInput {
  queryTerms: string[];
  candidates: GateCandidate[];
}

export interface MultiVariantGateResult extends GateResult {
  supportingVariantIndexes: number[];
  rejectedCount: number;
}

const REASON_STRENGTH: Record<GateReason, number> = {
  NO_RESULTS: 0,
  WEAK_EVIDENCE: 1,
  SEMANTIC_AND_KEYWORD_MATCH: 2,
  STRONG_SEMANTIC_MATCH: 3,
};

export function evaluateRelevanceAcrossVariants(variants: VariantGateInput[], thresholds: GateThresholds): MultiVariantGateResult {
  const results = variants.map((variant) => evaluateRelevance(variant.queryTerms, variant.candidates, thresholds));
  const primary = results[0] ?? evaluateRelevance([], [], thresholds);
  const supported = new Set<string>();
  const supportingVariantIndexes: number[] = [];
  let reason: GateReason = primary.reason;
  results.forEach((result, index) => {
    if (result.supportedChunkIds.length > 0) {
      supportingVariantIndexes.push(index);
    }
    for (const chunkId of result.supportedChunkIds) {
      supported.add(chunkId);
    }
    if (REASON_STRENGTH[result.reason] > REASON_STRENGTH[reason]) {
      reason = result.reason;
    }
  });
  const distances = results.map((result) => result.bestVectorDistance).filter((distance): distance is number => distance !== null);
  const candidateCount = new Set(variants.flatMap((variant) => variant.candidates.map((candidate) => candidate.chunkId))).size;
  return {
    decision: supported.size > 0 ? 'EVIDENCE_FOUND' : 'INSUFFICIENT_EVIDENCE',
    reason,
    supportedChunkIds: [...supported],
    assessments: primary.assessments,
    bestVectorDistance: distances.length > 0 ? Math.min(...distances) : null,
    bestKeywordCoverage: results.reduce((best, result) => Math.max(best, result.bestKeywordCoverage), 0),
    supportingVariantIndexes,
    rejectedCount: candidateCount - supported.size,
  };
}
