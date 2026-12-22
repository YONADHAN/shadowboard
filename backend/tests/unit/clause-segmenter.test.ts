import { describe, expect, it } from 'vitest';
import { splitIntoClauses } from '../../src/intelligence/clause-segmenter.js';
import { toEvidenceItems, type SelectedEvidence } from '../../src/services/evidence.service.js';

const CONTENT = '2. Passwords\nSEC-2.1 Passwords are personal. SEC-2.2 Passwords must be at least 14 characters long.';

describe('splitIntoClauses', () => {
  it('splits a multi-clause chunk into exact clause segments', () => {
    const segments = splitIntoClauses(CONTENT, 'SEC-2.1, SEC-2.2');
    expect(segments).toEqual([
      { clauseIdentifier: 'SEC-2.1', text: 'SEC-2.1 Passwords are personal.' },
      { clauseIdentifier: 'SEC-2.2', text: 'SEC-2.2 Passwords must be at least 14 characters long.' },
    ]);
    for (const segment of segments) {
      expect(CONTENT).toContain(segment.text);
    }
  });

  it('keeps single-clause and unlabelled chunks whole', () => {
    expect(splitIntoClauses(CONTENT, 'SEC-2.1')).toEqual([{ clauseIdentifier: 'SEC-2.1', text: CONTENT }]);
    expect(splitIntoClauses(CONTENT, null)).toEqual([{ clauseIdentifier: null, text: CONTENT }]);
  });

  it('keeps the chunk whole when an identifier cannot be located', () => {
    expect(splitIntoClauses(CONTENT, 'SEC-2.1, SEC-9.9')).toEqual([{ clauseIdentifier: 'SEC-2.1, SEC-9.9', text: CONTENT }]);
  });

  it('does not match an identifier inside a longer identifier', () => {
    const content = 'SEC-2.10 Long clause. SEC-2.1 Short clause.';
    expect(splitIntoClauses(content, 'SEC-2.1, SEC-2.10')).toEqual([
      { clauseIdentifier: 'SEC-2.10', text: 'SEC-2.10 Long clause.' },
      { clauseIdentifier: 'SEC-2.1', text: 'SEC-2.1 Short clause.' },
    ]);
  });
});

describe('toEvidenceItems', () => {
  it('numbers clause-level evidence sequentially and keeps chunk and version metadata', () => {
    const selected = [
      {
        chunkId: 'chunk-1',
        policyId: 'policy-1',
        policyVersionId: 'version-1',
        policyTitle: 'Information Security Policy',
        policyVersionNumber: 2,
        sectionTitle: '2. Passwords',
        clauseIdentifier: 'SEC-2.1, SEC-2.2',
        pageStart: 1,
        pageEnd: 1,
        content: CONTENT,
        evidenceId: 'E1',
      },
      {
        chunkId: 'chunk-2',
        policyId: 'policy-1',
        policyVersionId: 'version-1',
        policyTitle: 'Information Security Policy',
        policyVersionNumber: 2,
        sectionTitle: '3. Devices',
        clauseIdentifier: 'SEC-3.1',
        pageStart: 2,
        pageEnd: 2,
        content: 'SEC-3.1 Company laptops must be locked.',
        evidenceId: 'E2',
      },
    ] as unknown as SelectedEvidence[];

    const items = toEvidenceItems(selected);

    expect(items.map((item) => [item.evidenceId, item.chunkId, item.clauseIdentifier])).toEqual([
      ['E1', 'chunk-1', 'SEC-2.1'],
      ['E2', 'chunk-1', 'SEC-2.2'],
      ['E3', 'chunk-2', 'SEC-3.1'],
    ]);
    expect(items[1]).toMatchObject({ policyVersionId: 'version-1', policyVersionNumber: 2, pageStart: 1, sectionTitle: '2. Passwords' });
  });
});
