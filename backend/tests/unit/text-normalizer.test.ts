import { describe, expect, it } from 'vitest';
import { normalizeDocument, normalizePageText } from '../../src/intelligence/text-normalizer.js';
import { isBulletLine, isHeadingLine, matchClauseIdentifier } from '../../src/intelligence/text-structure.js';

describe('text structure detection', () => {
  it.each([
    ['1. Access Control', true],
    ['Section 4: Data Retention', true],
    ['PART II GENERAL PROVISIONS', true],
    ['INFORMATION SECURITY POLICY', true],
    ['1. Employees must report every incident to the security team within one hour.', false],
    ['SEC-1.1 Each worker must use an assigned account.', false],
    ['Schedule a meeting with the data protection officer', false],
    ['Shared accounts are prohibited.', false],
  ])('treats %j as heading: %s', (line, expected) => {
    expect(isHeadingLine(line)).toBe(expected);
  });

  it.each([
    ['SEC-1.1 Each worker must use an assigned account.', 'SEC-1.1'],
    ['HR-12 Leave requests must be approved.', 'HR-12'],
    ['4.2.1 Backups are tested monthly.', '4.2.1'],
    ['Clause 7.3 Termination terms apply.', 'Clause 7.3'],
    ['1. Access Control', null],
    ['Access must be reviewed.', null],
  ])('extracts the clause identifier from %j', (line, expected) => {
    expect(matchClauseIdentifier(line)).toBe(expected);
  });

  it('recognises bullet and list items', () => {
    expect(isBulletLine('• Use strong passwords')).toBe(true);
    expect(isBulletLine('- Lock your screen')).toBe(true);
    expect(isBulletLine('(a) personal data')).toBe(true);
    expect(isBulletLine('Passwords must be strong')).toBe(false);
  });
});

describe('normalizePageText', () => {
  it('normalizes line endings, whitespace, ligatures and control characters', () => {
    const raw = 'Con\uFB01dential\u00A0data\u0007  must   be\tencrypted.\r\n\r\n\r\n\r\nNext   paragraph.';
    expect(normalizePageText(raw)).toBe('Confidential data must be encrypted.\n\nNext paragraph.');
  });

  it('joins wrapped lines and repairs hyphenated words', () => {
    const raw = 'SEC-1.2 Multi-factor authentication must be enabled for company email and remote\naccess to internal net-\nworks.';
    expect(normalizePageText(raw)).toBe(
      'SEC-1.2 Multi-factor authentication must be enabled for company email and remote access to internal networks.',
    );
  });

  it('keeps headings, clause identifiers and bullets on their own lines', () => {
    const raw = [
      '1. Access Control',
      'SEC-1.1 Accounts are personal,',
      'never shared.',
      'SEC-1.2 Passwords must:',
      '• be at least 14 characters',
      '• never be reused',
      '2. Data Handling',
      'SEC-2.1 Encrypt data.',
    ].join('\n');
    expect(normalizePageText(raw).split('\n')).toEqual([
      '1. Access Control',
      'SEC-1.1 Accounts are personal, never shared.',
      'SEC-1.2 Passwords must:',
      '• be at least 14 characters',
      '• never be reused',
      '2. Data Handling',
      'SEC-2.1 Encrypt data.',
    ]);
  });

  it('does not join a lowercase line onto a heading', () => {
    expect(normalizePageText('2. Scope\nthis policy applies to all staff.')).toBe('2. Scope\nthis policy applies to all staff.');
  });

  it('preserves paragraph breaks', () => {
    expect(normalizePageText('First paragraph.\n\nSecond paragraph.')).toBe('First paragraph.\n\nSecond paragraph.');
  });
});

describe('normalizeDocument', () => {
  const page = (pageNumber: number, body: string[]) => ({
    pageNumber,
    text: ['ACME Corp - Confidential', ...body, `Page ${pageNumber} of 4`].join('\n'),
  });

  it('removes repeated headers, footers and page numbers while keeping page association', () => {
    const document = normalizeDocument([
      page(1, ['1. Purpose', 'This policy protects data.']),
      page(2, ['2. Scope', 'It applies to all staff.']),
      page(3, ['3. Access', 'SEC-3.1 Use personal accounts.']),
      page(4, ['4. Review', 'The policy is reviewed yearly.']),
    ]);

    expect(document.pages.map((normalized) => normalized.pageNumber)).toEqual([1, 2, 3, 4]);
    expect(document.pages[0]?.normalizedText).toBe('1. Purpose\nThis policy protects data.');
    expect(document.pages[2]?.normalizedText).toBe('3. Access\nSEC-3.1 Use personal accounts.');
    expect(document.removedRepeatedLines).toContain('ACME Corp - Confidential');
    expect(document.pages.every((normalized) => !normalized.normalizedText.includes('Page'))).toBe(true);
  });

  it('keeps the raw text separate from the normalized text', () => {
    const raw = 'Line  one\r\ncontinues here.';
    const document = normalizeDocument([{ pageNumber: 1, text: raw }]);
    expect(document.pages[0]).toEqual({ pageNumber: 1, rawText: raw, normalizedText: 'Line one continues here.' });
  });

  it('does not remove repeated lines from short documents or from the body of a page', () => {
    const shortDocument = normalizeDocument([
      { pageNumber: 1, text: 'Company Policy\nRule one applies.' },
      { pageNumber: 2, text: 'Company Policy\nRule two applies.' },
    ]);
    expect(shortDocument.pages[1]?.normalizedText).toBe('Company Policy\nRule two applies.');

    const bodyRepeat = normalizeDocument(
      [1, 2, 3].map((pageNumber) => ({
        pageNumber,
        text: `Heading ${pageNumber}\nIntro ${pageNumber}\nAll staff must comply.\nDetails ${pageNumber}.\nClosing ${pageNumber}.`,
      })),
    );
    expect(bodyRepeat.pages.every((normalized) => normalized.normalizedText.includes('All staff must comply.'))).toBe(true);
  });

  it('keeps numbered headings that start every page', () => {
    const document = normalizeDocument(
      [1, 2, 3].map((pageNumber) => ({
        pageNumber,
        text: `ACME Corp - Internal\n${pageNumber}. Section ${pageNumber}\nSEC-${pageNumber}.1 Staff must comply with rule ${pageNumber}.\nPage footer`,
      })),
    );
    expect(document.pages.map((page) => page.normalizedText)).toEqual([
      '1. Section 1\nSEC-1.1 Staff must comply with rule 1.',
      '2. Section 2\nSEC-2.1 Staff must comply with rule 2.',
      '3. Section 3\nSEC-3.1 Staff must comply with rule 3.',
    ]);
  });

  it('never treats a wrapped continuation line as a footer', () => {
    const document = normalizeDocument(
      [1, 2, 3].map((pageNumber) => ({
        pageNumber,
        text: `Header\nSEC-${pageNumber}.1 Data must be encrypted and backed\nup every night to a separate region.\nPage footer`,
      })),
    );
    expect(document.pages[0]?.normalizedText).toBe('SEC-1.1 Data must be encrypted and backed up every night to a separate region.');
  });

  it('is deterministic', () => {
    const input = [page(1, ['1. Purpose', 'Text.']), page(2, ['2. Scope', 'More text.']), page(3, ['3. End', 'Done.'])];
    expect(normalizeDocument(input)).toEqual(normalizeDocument(input));
  });
});
