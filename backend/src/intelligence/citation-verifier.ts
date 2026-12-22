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

export type CitationRejectionReason = 'UNKNOWN_EVIDENCE' | 'CLAUSE_MISMATCH' | 'TITLE_MISMATCH' | 'VERSION_MISMATCH' | 'QUOTE_NOT_FOUND';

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
}

function normalizeText(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function normalizeQuote(value: string): string {
  return normalizeText(value)
    .replace(/^["']+|["']+$/g, '')
    .replace(/^(\.\.\.|\u2026)\s*/, '')
    .replace(/\s*(\.\.\.|\u2026)$/, '')
    .trim();
}

function clauseParts(value: string | null): string[] {
  return (value ?? '')
    .split(',')
    .map((part) => normalizeText(part))
    .filter(Boolean);
}

function resolveClause(cited: string | null, evidence: CitableEvidence): { matches: boolean; clause: string | null } {
  const available = clauseParts(evidence.clauseIdentifier);
  const requested = clauseParts(cited);
  if (available.length === 0) {
    return { matches: requested.length === 0, clause: null };
  }
  if (requested.length === 0 || !requested.every((part) => available.includes(part))) {
    return { matches: false, clause: null };
  }
  const original = (evidence.clauseIdentifier ?? '').split(',').map((part) => part.trim()).filter(Boolean);
  const selected = original.filter((part) => requested.includes(normalizeText(part)));
  return { matches: true, clause: selected.join(', ') };
}

function checkCitation(violation: AnalysisViolationOutput, evidence: CitableEvidence | undefined): CitationRejectionReason | { clause: string | null } {
  if (!evidence) {
    return 'UNKNOWN_EVIDENCE';
  }
  const clause = resolveClause(violation.clauseIdentifier, evidence);
  if (!clause.matches) {
    return 'CLAUSE_MISMATCH';
  }
  if (normalizeText(violation.policyTitle) !== normalizeText(evidence.policyTitle)) {
    return 'TITLE_MISMATCH';
  }
  if (violation.policyVersion !== evidence.policyVersionNumber) {
    return 'VERSION_MISMATCH';
  }
  const quote = normalizeQuote(violation.evidence);
  if (quote.length < 8 || !normalizeText(evidence.content).includes(quote)) {
    return 'QUOTE_NOT_FOUND';
  }
  return { clause: clause.clause };
}

export function verifyCitations(violations: AnalysisViolationOutput[], evidence: CitableEvidence[]): CitationVerification {
  const byId = new Map(evidence.map((item) => [item.evidenceId, item]));
  const verified: VerifiedViolation[] = [];
  const rejected: CitationRejection[] = [];
  const seen = new Set<string>();
  violations.forEach((violation, index) => {
    const source = byId.get(violation.evidenceId);
    const outcome = checkCitation(violation, source);
    if (typeof outcome === 'string' || !source) {
      rejected.push({ index, evidenceId: violation.evidenceId, reason: typeof outcome === 'string' ? outcome : 'UNKNOWN_EVIDENCE' });
      return;
    }
    const key = `${source.evidenceId}|${outcome.clause ?? ''}|${normalizeQuote(violation.evidence)}`;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    verified.push({
      evidenceId: source.evidenceId,
      chunkId: source.chunkId,
      policyId: source.policyId,
      policyVersionId: source.policyVersionId,
      policyTitle: source.policyTitle,
      policyVersionNumber: source.policyVersionNumber,
      clauseIdentifier: outcome.clause,
      pageStart: source.pageStart,
      pageEnd: source.pageEnd,
      explanation: violation.explanation,
      evidence: violation.evidence.trim(),
    });
  });
  return { verified, rejected };
}
