import { extname } from 'node:path';
import { PDF_RULES } from '../config/constants.js';

const MAX_ORIGINAL_FILENAME_LENGTH = 255;

export function hasPdfExtension(filename: string): boolean {
  return extname(filename).toLowerCase() === PDF_RULES.ALLOWED_EXTENSION;
}

export function isAllowedPdfMimeType(mimeType: string): boolean {
  return (PDF_RULES.ALLOWED_MIME_TYPES as readonly string[]).includes(mimeType.toLowerCase());
}

export function hasPdfSignature(firstBytes: Buffer): boolean {
  return firstBytes.subarray(0, PDF_RULES.SIGNATURE.length).toString('latin1') === PDF_RULES.SIGNATURE;
}

export function sanitizeOriginalFilename(filename: string): string {
  const lastSegment = filename.split(/[\\/]/).pop() ?? '';
  const withoutControlCharacters = lastSegment.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  const safeName = withoutControlCharacters.length > 0 ? withoutControlCharacters : 'document.pdf';
  return safeName.slice(-MAX_ORIGINAL_FILENAME_LENGTH);
}
