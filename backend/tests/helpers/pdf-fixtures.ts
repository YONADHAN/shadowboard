import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const LINE_HEIGHT = 16;

export async function buildTextPdf(pages: string[][]): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (const lines of pages) {
    const page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    lines.forEach((line, index) => {
      page.drawText(line, { x: 50, y: PAGE_HEIGHT - 60 - index * LINE_HEIGHT, size: 11, font });
    });
  }
  return Buffer.from(await pdf.save());
}

export async function buildImageOnlyPdf(pageCount = 2): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  for (let index = 0; index < pageCount; index += 1) {
    const page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    page.drawRectangle({ x: 50, y: 50, width: 495, height: 742, color: rgb(0.85, 0.85, 0.85) });
  }
  return Buffer.from(await pdf.save());
}

export async function buildBlankPdf(pageCount = 1): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  for (let index = 0; index < pageCount; index += 1) {
    pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  }
  return Buffer.from(await pdf.save());
}

export const SECURITY_POLICY_PAGES: string[][] = [
  [
    'Information Security Policy',
    'Version 2.0 - Effective January 2026',
    '1. Access Control',
    'SEC-1.1 Each worker must use an individually assigned account for all company systems.',
    'Shared accounts are prohibited except where approved by the security team.',
    'SEC-1.2 Multi-factor authentication must be enabled for company email and remote',
    'access to internal networks.',
    'SEC-1.3 Access rights must be reviewed every quarter by the system owner.',
    '2. Data Handling',
    'SEC-2.1 Confidential data must be encrypted at rest and in transit.',
  ],
  [
    'SEC-2.2 Customer records must not be copied to personal devices or personal cloud',
    'storage services under any circumstances.',
    'SEC-2.3 Printed confidential documents must be shredded after use.',
    '3. Incident Reporting',
    'SEC-3.1 Suspected security incidents must be reported to the security team within',
    'one hour of discovery.',
    'SEC-3.2 Lost or stolen laptops and phones must be reported immediately.',
  ],
];

export function buildSecurityPolicyPdf(): Promise<Buffer> {
  return buildTextPdf(SECURITY_POLICY_PAGES);
}
