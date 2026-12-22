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

export type CitationRejectionReason = 'UNKNOWN_EVIDENCE' | 'UNSUPPORTED_CLAUSE_REFERENCE';

const CLAUSE_REFERENCE_PATTERN = /\b[A-Z]{2,6}-\d+(?:\.\d+)+\b/g;

function suppliedClauses(evidence: CitableEvidence[]): Set<string> {
  return new Set(
    evidence.flatMap((item) =>
      (item.clauseIdentifier ?? '')
        .split(',')
        .map((clause) => clause.trim().toUpperCase())
        .filter(Boolean),
    ),
  );
}

export function findUnsupportedClauseReferences(texts: string[], evidence: CitableEvidence[]): string[] {
  const allowed = suppliedClauses(evidence);
  const unsupported = new Set<string>();
  for (const text of texts) {
    for (const match of text.toUpperCase().matchAll(CLAUSE_REFERENCE_PATTERN)) {
      if (!allowed.has(match[0])) {
        unsupported.add(match[0]);
      }
    }
  }
  return [...unsupported];
}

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
    if (findUnsupportedClauseReferences([violation.explanation], evidence).length > 0) {
      rejected.push({ index, evidenceId: violation.evidenceId, reason: 'UNSUPPORTED_CLAUSE_REFERENCE' });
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
