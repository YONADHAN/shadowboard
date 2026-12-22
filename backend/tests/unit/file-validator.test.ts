import { describe, expect, it } from 'vitest';
import { buildPolicyDocumentPath, resolveStoragePath } from '../../src/utils/file-storage.js';
import { hasPdfExtension, hasPdfSignature, isAllowedPdfMimeType, sanitizeOriginalFilename } from '../../src/utils/file-validator.js';

describe('file validation', () => {
  it('accepts only the .pdf extension, case-insensitively', () => {
    expect(hasPdfExtension('Policy.PDF')).toBe(true);
    expect(hasPdfExtension('policy.pdf.exe')).toBe(false);
    expect(hasPdfExtension('policy')).toBe(false);
  });

  it('accepts only PDF MIME types', () => {
    expect(isAllowedPdfMimeType('application/pdf')).toBe(true);
    expect(isAllowedPdfMimeType('application/x-pdf')).toBe(true);
    expect(isAllowedPdfMimeType('text/html')).toBe(false);
  });

  it('checks the PDF file signature', () => {
    expect(hasPdfSignature(Buffer.from('%PDF-1.7\n'))).toBe(true);
    expect(hasPdfSignature(Buffer.from('<html>'))).toBe(false);
    expect(hasPdfSignature(Buffer.alloc(0))).toBe(false);
  });

  it('keeps only a safe last path segment of the original filename', () => {
    expect(sanitizeOriginalFilename('../../etc/passwd.pdf')).toBe('passwd.pdf');
    expect(sanitizeOriginalFilename('C:\\Users\\me\\policy.pdf')).toBe('policy.pdf');
    expect(sanitizeOriginalFilename('bad\u0000name\u0007.pdf')).toBe('badname.pdf');
    expect(sanitizeOriginalFilename('   ')).toBe('document.pdf');
    expect(sanitizeOriginalFilename(`${'a'.repeat(300)}.pdf`)).toHaveLength(255);
  });
});

describe('storage paths', () => {
  it('builds document paths from server-generated identifiers', () => {
    expect(buildPolicyDocumentPath('policy-1', 'version-1')).toBe('policies/policy-1/version-1.pdf');
  });

  it('rejects paths that escape the storage directory', () => {
    expect(() => resolveStoragePath('../outside.pdf')).toThrow();
    expect(() => resolveStoragePath('/etc/passwd')).toThrow();
    expect(resolveStoragePath('policies/a/b.pdf')).toMatch(/policies\/a\/b\.pdf$/);
  });
});
