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
