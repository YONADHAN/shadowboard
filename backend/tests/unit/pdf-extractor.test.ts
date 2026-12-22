import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PdfExtractionError, buildExtractionResult, extractPdfText, readPdfPageCount } from '../../src/intelligence/pdf-extractor.js';
import { buildBlankPdf, buildImageOnlyPdf, buildSecurityPolicyPdf, buildTextPdf } from '../helpers/pdf-fixtures.js';

let directory: string;

async function writePdf(name: string, content: Buffer): Promise<string> {
  const filePath = join(directory, name);
  await writeFile(filePath, content);
  return filePath;
}

async function expectExtractionFailure(filePath: string, reason: string) {
  const error = await extractPdfText(filePath).catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(PdfExtractionError);
  expect((error as PdfExtractionError).reason).toBe(reason);
}

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 'shadowboard-extractor-'));
});

afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
});

describe('extractPdfText', () => {
  it('extracts text page by page from a valid PDF', async () => {
    const result = await extractPdfText(await writePdf('policy.pdf', await buildSecurityPolicyPdf()));

    expect(result.totalPages).toBe(2);
    expect(result.pages.map((page) => page.pageNumber)).toEqual([1, 2]);
    expect(result.pages[0]?.text).toContain('SEC-1.1 Each worker must use an individually assigned account');
    expect(result.pages[0]?.text).not.toContain('SEC-2.2');
    expect(result.pages[1]?.text).toContain('SEC-2.2 Customer records must not be copied');
    expect(result.emptyPageNumbers).toEqual([]);
    expect(result.extractedCharacterCount).toBeGreaterThan(500);
  });

  it('reports empty pages inside an otherwise readable document', async () => {
    const body = Array.from({ length: 8 }, (_, index) => `POL-${index + 1} Employees must follow rule number ${index + 1} at all times.`);
    const result = await extractPdfText(await writePdf('gap.pdf', await buildTextPdf([body, [], body])));

    expect(result.totalPages).toBe(3);
    expect(result.emptyPageNumbers).toEqual([2]);
    expect(result.pages[1]).toMatchObject({ pageNumber: 2, isEmpty: true });
  });

  it('flags a blank PDF as needing OCR', async () => {
    await expectExtractionFailure(await writePdf('blank.pdf', await buildBlankPdf(3)), 'NEEDS_OCR');
  });

  it('flags an image-only PDF as needing OCR', async () => {
    await expectExtractionFailure(await writePdf('scan.pdf', await buildImageOnlyPdf(2)), 'NEEDS_OCR');
  });

  it('rejects a corrupted PDF', async () => {
    await expectExtractionFailure(await writePdf('broken.pdf', Buffer.from('%PDF-1.7\nnot really a pdf')), 'INVALID_PDF');
  });

  it('reads the page count of a valid PDF', async () => {
    expect(await readPdfPageCount(await writePdf('count.pdf', await buildBlankPdf(4)))).toBe(4);
  });
});

describe('buildExtractionResult', () => {
  it('counts characters without whitespace and marks short pages as empty', () => {
    const result = buildExtractionResult(['  a  b  ', 'This page has plenty of selectable text in it.']);
    expect(result.pages[0]).toMatchObject({ characterCount: 2, isEmpty: true });
    expect(result.pages[1]?.isEmpty).toBe(false);
    expect(result.emptyPageNumbers).toEqual([1]);
  });
});
