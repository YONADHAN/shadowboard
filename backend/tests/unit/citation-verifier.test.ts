import { describe, expect, it } from 'vitest';
import { verifyCitations, type CitableEvidence } from '../../src/intelligence/citation-verifier.js';
import type { AnalysisViolationOutput } from '../../src/intelligence/output-validator.js';

const EVIDENCE: CitableEvidence[] = [
  {
    evidenceId: 'E1',
    chunkId: 'chunk-1',
    policyId: 'policy-1',
    policyVersionId: 'version-1',
    policyTitle: 'Information Security Policy',
    policyVersionNumber: 2,
    clauseIdentifier: 'SEC-2.1, SEC-2.2',
    pageStart: 1,
    pageEnd: 2,
    content: 'SEC-2.1 Passwords are personal and confidential. Employees must never share their passwords,\nPINs or login credentials. SEC-2.2 Passwords must be at least 14 characters long.',
  },
  {
    evidenceId: 'E2',
    chunkId: 'chunk-2',
    policyId: 'policy-2',
    policyVersionId: 'version-2',
    policyTitle: 'Financial Compliance Policy',
    policyVersionNumber: 1,
    clauseIdentifier: null,
    pageStart: 1,
    pageEnd: 1,
    content: 'This policy applies to every employee who spends company money.',
  },
];

function violation(overrides: Partial<AnalysisViolationOutput> = {}): AnalysisViolationOutput {
  return {
    evidenceId: 'E1',
    clauseIdentifier: 'SEC-2.1',
    policyTitle: 'Information Security Policy',
    policyVersion: 2,
    explanation: 'Sharing a password is prohibited.',
    evidence: 'Employees must never share their passwords',
    ...overrides,
  };
}

describe('verifyCitations', () => {
  it('accepts an exact citation and returns server-resolved metadata', () => {
    const result = verifyCitations([violation()], EVIDENCE);

    expect(result.rejected).toEqual([]);
    expect(result.verified).toEqual([
      {
        evidenceId: 'E1',
        chunkId: 'chunk-1',
        policyId: 'policy-1',
        policyVersionId: 'version-1',
        policyTitle: 'Information Security Policy',
        policyVersionNumber: 2,
        clauseIdentifier: 'SEC-2.1',
        pageStart: 1,
        pageEnd: 2,
        explanation: 'Sharing a password is prohibited.',
        evidence: 'Employees must never share their passwords',
      },
    ]);
  });

  it('tolerates case, whitespace, smart quotes, surrounding quotes and ellipses in the quotation', () => {
    const quote = '\u201C\u2026employees   must never share their passwords, PINs or login credentials\u2026\u201D';
    const result = verifyCitations([violation({ evidence: quote, policyTitle: 'information security policy' })], EVIDENCE);
    expect(result.verified).toHaveLength(1);
  });

  it.each([
    ['an unknown evidence id', { evidenceId: 'E9' }, 'UNKNOWN_EVIDENCE'],
    ['a clause that is not in the cited evidence', { clauseIdentifier: 'SEC-4.2' }, 'CLAUSE_MISMATCH'],
    ['a missing clause for evidence that has one', { clauseIdentifier: null }, 'CLAUSE_MISMATCH'],
    ['a different policy title', { policyTitle: 'Employee Code of Conduct' }, 'TITLE_MISMATCH'],
    ['a different version', { policyVersion: 3 }, 'VERSION_MISMATCH'],
    ['a fabricated quotation', { evidence: 'Employees may share passwords with their manager' }, 'QUOTE_NOT_FOUND'],
    ['a quotation that is too short to verify', { evidence: 'share' }, 'QUOTE_NOT_FOUND'],
  ])('rejects %s', (_label, overrides: Partial<AnalysisViolationOutput>, reason) => {
    const result = verifyCitations([violation(overrides)], EVIDENCE);
    expect(result.verified).toEqual([]);
    expect(result.rejected).toEqual([{ index: 0, evidenceId: overrides.evidenceId ?? 'E1', reason }]);
  });

  it('rejects a quotation copied from a different evidence item', () => {
    const result = verifyCitations([violation({ evidence: 'This policy applies to every employee who spends company money.' })], EVIDENCE);
    expect(result.rejected[0]?.reason).toBe('QUOTE_NOT_FOUND');
  });

  it('keeps valid citations and removes invalid ones from the same response', () => {
    const result = verifyCitations([violation({ clauseIdentifier: 'SEC-9.9' }), violation({ clauseIdentifier: 'SEC-2.2', evidence: 'Passwords must be at least 14 characters long' })], EVIDENCE);
    expect(result.verified.map((item) => item.clauseIdentifier)).toEqual(['SEC-2.2']);
    expect(result.rejected).toEqual([{ index: 0, evidenceId: 'E1', reason: 'CLAUSE_MISMATCH' }]);
  });

  it('collapses duplicate citations', () => {
    const result = verifyCitations([violation(), violation({ explanation: 'Repeated.' })], EVIDENCE);
    expect(result.verified).toHaveLength(1);
  });

  it('accepts a citation without a clause only when the evidence has no clause identifier', () => {
    const result = verifyCitations(
      [
        violation({
          evidenceId: 'E2',
          clauseIdentifier: null,
          policyTitle: 'Financial Compliance Policy',
          policyVersion: 1,
          evidence: 'applies to every employee who spends company money',
        }),
      ],
      EVIDENCE,
    );
    expect(result.verified[0]?.clauseIdentifier).toBeNull();
  });
});
