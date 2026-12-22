import { describe, expect, it } from 'vitest';
import { chunkDocument, estimateTokenCount } from '../../src/intelligence/chunker.js';
import { normalizeDocument } from '../../src/intelligence/text-normalizer.js';
import { SECURITY_POLICY_PAGES } from '../helpers/pdf-fixtures.js';

function securityPolicyChunks() {
  const normalized = normalizeDocument(SECURITY_POLICY_PAGES.map((lines, index) => ({ pageNumber: index + 1, text: lines.join('\n') })));
  return chunkDocument(normalized.pages);
}

function longClause(identifier: string, sentences: number): string {
  return `${identifier} ${Array.from({ length: sentences }, (_, index) => `Requirement sentence number ${index + 1} describes a specific control obligation.`).join(' ')}`;
}

describe('chunkDocument', () => {
  it('creates one chunk per clause with its section title and clause identifier', () => {
    const chunks = securityPolicyChunks();
    const clauses = chunks.map((chunk) => chunk.clauseIdentifier);

    expect(clauses).toEqual([null, 'SEC-1.1', 'SEC-1.2', 'SEC-1.3', 'SEC-2.1', 'SEC-2.2', 'SEC-2.3', 'SEC-3.1', 'SEC-3.2']);
    expect(chunks.find((chunk) => chunk.clauseIdentifier === 'SEC-1.2')).toMatchObject({
      sectionTitle: '1. Access Control',
      content: 'SEC-1.2 Multi-factor authentication must be enabled for company email and remote access to internal networks.',
      pageStart: 1,
      pageEnd: 1,
    });
    expect(chunks.find((chunk) => chunk.clauseIdentifier === 'SEC-3.1')?.sectionTitle).toBe('3. Incident Reporting');
  });

  it('keeps a clause together with its continuation lines', () => {
    const chunk = securityPolicyChunks().find((candidate) => candidate.clauseIdentifier === 'SEC-1.1');
    expect(chunk?.content).toBe(
      'SEC-1.1 Each worker must use an individually assigned account for all company systems.\nShared accounts are prohibited except where approved by the security team.',
    );
  });

  it('tracks the page of every chunk and carries a section across a page break', () => {
    const chunks = securityPolicyChunks();
    expect(chunks.find((chunk) => chunk.clauseIdentifier === 'SEC-2.1')).toMatchObject({ pageStart: 1, pageEnd: 1 });
    expect(chunks.find((chunk) => chunk.clauseIdentifier === 'SEC-2.2')).toMatchObject({
      pageStart: 2,
      pageEnd: 2,
      sectionTitle: '2. Data Handling',
    });
  });

  it('records page ranges for a clause spanning two pages', () => {
    const chunks = chunkDocument([
      { pageNumber: 1, normalizedText: '1. Scope\nSEC-1.1 This clause starts on the first page and keeps going' },
      { pageNumber: 2, normalizedText: 'until it finishes on the second page of the document.' },
    ]);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({ clauseIdentifier: 'SEC-1.1', pageStart: 1, pageEnd: 2 });
  });

  it('numbers chunks sequentially and computes token counts', () => {
    const chunks = securityPolicyChunks();
    expect(chunks.map((chunk) => chunk.chunkIndex)).toEqual(chunks.map((_chunk, index) => index));
    for (const chunk of chunks) {
      expect(chunk.tokenCount).toBe(estimateTokenCount(chunk.content));
    }
  });

  it('combines tiny clauses in the same section', () => {
    const chunks = chunkDocument([
      { pageNumber: 1, normalizedText: '1. Definitions\nDEF-1 Staff.\nDEF-2 Device.\nDEF-3 A company-owned laptop or phone issued to staff.\n2. Rules\nRUL-1 Staff must lock devices when unattended.' },
    ]);
    expect(chunks.map((chunk) => chunk.clauseIdentifier)).toEqual(['DEF-1, DEF-2, DEF-3', 'RUL-1']);
    expect(chunks[0]?.content).toBe('DEF-1 Staff.\nDEF-2 Device.\nDEF-3 A company-owned laptop or phone issued to staff.');
  });

  it('does not merge tiny clauses across sections', () => {
    const chunks = chunkDocument([{ pageNumber: 1, normalizedText: '1. One\nA-1 Tiny.\n2. Two\nB-1 Also tiny.' }]);
    expect(chunks.map((chunk) => chunk.sectionTitle)).toEqual(['1. One', '2. Two']);
  });

  it('splits an oversized clause into overlapping chunks that keep its metadata', () => {
    const options = { maxTokens: 60, minTokens: 5, overlapTokens: 15 };
    const chunks = chunkDocument([{ pageNumber: 3, normalizedText: `4. Logging\n${longClause('LOG-4.1', 12)}` }], options);

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk).toMatchObject({ clauseIdentifier: 'LOG-4.1', sectionTitle: '4. Logging', pageStart: 3, pageEnd: 3 });
      expect(chunk.tokenCount).toBeLessThanOrEqual(options.maxTokens);
    }
    for (let index = 1; index < chunks.length; index += 1) {
      const previousWords = (chunks[index - 1]?.content ?? '').split(/\s+/);
      const firstWord = (chunks[index]?.content ?? '').split(/\s+/)[0] ?? '';
      expect(previousWords.slice(-12)).toContain(firstWord);
    }
    const allText = chunks.map((chunk) => chunk.content).join(' ');
    expect(allText).toContain('Requirement sentence number 12');
  });

  it('keeps preamble text before the first heading without a section', () => {
    const chunks = securityPolicyChunks();
    expect(chunks[0]).toMatchObject({ sectionTitle: null, clauseIdentifier: null, pageStart: 1 });
    expect(chunks[0]?.content).toContain('Information Security Policy');
  });

  it('separates unnumbered paragraphs into their own chunks', () => {
    const paragraph = (label: string) => `${label} paragraph explains the purpose of this policy in a few complete sentences for readers.`;
    const chunks = chunkDocument([{ pageNumber: 1, normalizedText: `1. Purpose\n${paragraph('First')}\n\n${paragraph('Second')}` }]);
    expect(chunks.map((chunk) => chunk.content)).toEqual([paragraph('First'), paragraph('Second')]);
  });

  it('is deterministic and ignores input page order', () => {
    const pages = [
      { pageNumber: 2, normalizedText: 'SEC-2.1 Second page clause with enough words to stand alone.' },
      { pageNumber: 1, normalizedText: '1. Rules\nSEC-1.1 First page clause with enough words to stand alone.' },
    ];
    const first = chunkDocument(pages);
    expect(chunkDocument([...pages].reverse())).toEqual(first);
    expect(first.map((chunk) => chunk.clauseIdentifier)).toEqual(['SEC-1.1', 'SEC-2.1']);
  });

  it('returns no chunks for empty input', () => {
    expect(chunkDocument([{ pageNumber: 1, normalizedText: '' }])).toEqual([]);
  });
});
