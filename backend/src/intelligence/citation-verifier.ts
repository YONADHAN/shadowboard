import type { AnalysisViolationOutput } from './output-validator.js';

export interface CitableEvidence {
  evidenceId: string;
  chunkId: string;
  policyId: string;
  policyVersionId: string;
  policyTitle: string;
  policyVersionNumber: number;
  clauseIdentifier: string | null;
  pageStart: number;
  pageEnd: number;
  content: string;
}

export type CitationRejectionReason = 'UNKNOWN_EVIDENCE';

export interface VerifiedViolation {
  evidenceId: string;
  chunkId: string;
  policyId: string;
  policyVersionId: string;
  policyTitle: string;
  policyVersionNumber: number;
  clauseIdentifier: string | null;
  pageStart: number;
  pageEnd: number;
  explanation: string;
  evidence: string;
}

export interface CitationRejection {
  index: number;
  evidenceId: string;
  reason: CitationRejectionReason;
}

export interface CitationVerification {
  verified: VerifiedViolation[];
  rejected: CitationRejection[];
  duplicateCount: number;
}

export function verifyCitations(violations: AnalysisViolationOutput[], evidence: CitableEvidence[]): CitationVerification {
  const byId = new Map(evidence.map((item) => [item.evidenceId, item]));
  const verified: VerifiedViolation[] = [];
  const rejected: CitationRejection[] = [];
  const cited = new Set<string>();
  let duplicateCount = 0;
  violations.forEach((violation, index) => {
    const source = byId.get(violation.evidenceId);
    if (!source) {
      rejected.push({ index, evidenceId: violation.evidenceId, reason: 'UNKNOWN_EVIDENCE' });
      return;
    }
    if (cited.has(source.evidenceId)) {
      duplicateCount += 1;
      return;
    }
    cited.add(source.evidenceId);
    verified.push({
      evidenceId: source.evidenceId,
      chunkId: source.chunkId,
      policyId: source.policyId,
      policyVersionId: source.policyVersionId,
      policyTitle: source.policyTitle,
      policyVersionNumber: source.policyVersionNumber,
      clauseIdentifier: source.clauseIdentifier,
      pageStart: source.pageStart,
      pageEnd: source.pageEnd,
      explanation: violation.explanation,
      evidence: source.content,
    });
  });
  return { verified, rejected, duplicateCount };
}
