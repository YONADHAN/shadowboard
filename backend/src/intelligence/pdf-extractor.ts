import { readFile } from 'node:fs/promises';
import { extractText, getDocumentProxy } from 'unpdf';
import { PDF_RULES } from '../config/constants.js';

export type PdfExtractionFailure = 'INVALID_PDF' | 'NO_PAGES' | 'NEEDS_OCR';

export class PdfExtractionError extends Error {
  readonly reason: PdfExtractionFailure;

  constructor(reason: PdfExtractionFailure, message: string) {
    super(message);
    this.name = 'PdfExtractionError';
    this.reason = reason;
  }
}

export interface ExtractedPage {
  pageNumber: number;
  text: string;
  characterCount: number;
  isEmpty: boolean;
}

export interface PdfExtractionResult {
  pages: ExtractedPage[];
  totalPages: number;
  extractedCharacterCount: number;
  emptyPageNumbers: number[];
}

type PdfDocument = Awaited<ReturnType<typeof getDocumentProxy>>;

async function openPdf(bytes: Uint8Array): Promise<PdfDocument> {
  try {
    return await getDocumentProxy(bytes, { verbosity: 0 });
  } catch {
    throw new PdfExtractionError('INVALID_PDF', 'The file is not a valid PDF or is corrupted');
  }
}

async function readPdfBytes(filePath: string): Promise<Uint8Array> {
  return new Uint8Array(await readFile(filePath));
}

function countMeaningfulCharacters(text: string): number {
  return text.replace(/\s+/g, '').length;
}

export async function readPdfPageCount(filePath: string): Promise<number> {
  const pdf = await openPdf(await readPdfBytes(filePath));
  try {
    return pdf.numPages;
  } finally {
    await pdf.loadingTask.destroy();
  }
}

export function buildExtractionResult(pageTexts: string[]): PdfExtractionResult {
  const pages = pageTexts.map((text, index) => {
    const characterCount = countMeaningfulCharacters(text);
    return {
      pageNumber: index + 1,
      text,
      characterCount,
      isEmpty: characterCount < PDF_RULES.MIN_PAGE_CHARACTERS,
    };
  });
  return {
    pages,
    totalPages: pages.length,
    extractedCharacterCount: pages.reduce((total, page) => total + page.characterCount, 0),
    emptyPageNumbers: pages.filter((page) => page.isEmpty).map((page) => page.pageNumber),
  };
}

export function assertUsableExtraction(result: PdfExtractionResult): void {
  if (result.totalPages === 0) {
    throw new PdfExtractionError('NO_PAGES', 'The PDF contains no pages');
  }
  if (result.extractedCharacterCount < PDF_RULES.MIN_DOCUMENT_CHARACTERS) {
    throw new PdfExtractionError(
      'NEEDS_OCR',
      'The PDF contains little or no selectable text. It may be scanned or image-only and requires OCR, which is not supported yet.',
    );
  }
  if (result.emptyPageNumbers.length / result.totalPages > PDF_RULES.MAX_EMPTY_PAGE_RATIO) {
    throw new PdfExtractionError(
      'NEEDS_OCR',
      `${result.emptyPageNumbers.length} of ${result.totalPages} pages have no selectable text. The document may be scanned and requires OCR, which is not supported yet.`,
    );
  }
}

export async function extractPdfText(filePath: string): Promise<PdfExtractionResult> {
  const pdf = await openPdf(await readPdfBytes(filePath));
  try {
    if (pdf.numPages === 0) {
      throw new PdfExtractionError('NO_PAGES', 'The PDF contains no pages');
    }
    const { text } = await extractText(pdf, { mergePages: false });
    const result = buildExtractionResult(text);
    assertUsableExtraction(result);
    return result;
  } finally {
    await pdf.loadingTask.destroy();
  }
}
