import { describe, expect, it } from 'vitest';
import { findUnsupportedClauseReferences, verifyCitations, type CitableEvidence } from '../../src/intelligence/citation-verifier.js';

const EVIDENCE: CitableEvidence[] = [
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
    content: 'SEC-2.1 Passwords are personal and confidential. Employees must never share their passwords.',
  },
  {
    evidenceId: 'E2',
    chunkId: 'chunk-1',
    policyId: 'policy-1',
    policyVersionId: 'version-1',
    policyTitle: 'Information Security Policy',
    policyVersionNumber: 2,
    clauseIdentifier: 'SEC-2.2',
    pageStart: 1,
    pageEnd: 2,
    content: 'SEC-2.2 Passwords must be at least 14 characters long.',
  },
];

describe('verifyCitations', () => {
  it('resolves every citation field from the supplied evidence, not from the model', () => {
    const result = verifyCitations([{ evidenceId: 'E1', explanation: 'Sharing a password is prohibited.' }], EVIDENCE);

    expect(result).toEqual({
      verified: [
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
          evidence: 'SEC-2.1 Passwords are personal and confidential. Employees must never share their passwords.',
        },
      ],
      rejected: [],
      duplicateCount: 0,
    });
  });

  it('rejects evidence identifiers that were not supplied to the model', () => {
    const result = verifyCitations(
      [
        { evidenceId: 'E9', explanation: 'Invented.' },
        { evidenceId: 'E2', explanation: 'Valid.' },
      ],
      EVIDENCE,
    );
    expect(result.verified.map((item) => item.clauseIdentifier)).toEqual(['SEC-2.2']);
    expect(result.rejected).toEqual([{ index: 0, evidenceId: 'E9', reason: 'UNKNOWN_EVIDENCE' }]);
  });

  it('collapses duplicate citations of the same evidence and counts them', () => {
    const result = verifyCitations(
      [
        { evidenceId: 'E1', explanation: 'First.' },
        { evidenceId: 'E1', explanation: 'Second.' },
      ],
      EVIDENCE,
    );
    expect(result.verified).toHaveLength(1);
    expect(result.verified[0]?.explanation).toBe('First.');
    expect(result.duplicateCount).toBe(1);
  });

  it('rejects all citations when no evidence was supplied', () => {
    const result = verifyCitations([{ evidenceId: 'E1', explanation: 'Nothing to cite.' }], []);
    expect(result.verified).toEqual([]);
    expect(result.rejected).toHaveLength(1);
  });

  it('returns nothing for an empty violation list', () => {
    expect(verifyCitations([], EVIDENCE)).toEqual({ verified: [], rejected: [], duplicateCount: 0 });
  });

  it('rejects a violation whose explanation names a clause that was not supplied', () => {
    const result = verifyCitations(
      [
        { evidenceId: 'E1', explanation: 'This also breaches FIN-9.9 on page 12.' },
        { evidenceId: 'E2', explanation: 'The password was short, which conflicts with SEC-2.2 and relates to SEC-2.1.' },
      ],
      EVIDENCE,
    );
    expect(result.rejected).toEqual([{ index: 0, evidenceId: 'E1', reason: 'UNSUPPORTED_CLAUSE_REFERENCE' }]);
    expect(result.verified.map((item) => item.evidenceId)).toEqual(['E2']);
  });

  it('finds clause references outside the supplied evidence, case-insensitively and across combined identifiers', () => {
    const combined: CitableEvidence[] = [{ ...EVIDENCE[0]!, clauseIdentifier: 'SEC-2.1, SEC-2.4' }];
    expect(findUnsupportedClauseReferences(['See sec-2.4 and SEC-2.1.', 'Unrelated ISO-27001 text and version 3.1'], combined)).toEqual([]);
    expect(findUnsupportedClauseReferences(['Escalate under COC-4.1 and SEC-2.1'], combined)).toEqual(['COC-4.1']);
    expect(findUnsupportedClauseReferences(['Anything at all mentioning SEC-1.1'], [])).toEqual(['SEC-1.1']);
  });
});
