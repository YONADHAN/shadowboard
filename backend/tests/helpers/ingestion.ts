import type { FastifyInstance } from 'fastify';
import { getEmbeddingDimensions, getEmbeddingModelName } from '../../src/intelligence/embedder.js';
import { ensureVectorIndex } from '../../src/intelligence/vector-indexer.js';
import { prepareVersionFromPages } from '../../src/services/ingestion-pipeline.service.js';
import { processNextJob } from '../../src/services/ingestion-worker.js';
import { publishPreparedVersion, type PublicationResult } from '../../src/services/version-publication.service.js';
import { buildMultipartFile } from './multipart.js';
import { SECURITY_POLICY_PAGES } from './pdf-fixtures.js';

export function toPageTexts(pages: string[][]) {
  return pages.map((lines, index) => ({ pageNumber: index + 1, text: lines.join('\n') }));
}

export async function publishTextVersion(
  policyId: string,
  versionId: string,
  pages: string[][] = SECURITY_POLICY_PAGES,
): Promise<PublicationResult> {
  ensureVectorIndex(getEmbeddingModelName(), getEmbeddingDimensions());
  return publishPreparedVersion(await prepareVersionFromPages(policyId, versionId, toPageTexts(pages)));
}

export async function uploadPdf(app: FastifyInstance, token: string, policyId: string, pdf: Buffer, filename = 'policy.pdf') {
  const multipart = buildMultipartFile(pdf, filename);
  const response = await app.inject({
    method: 'POST',
    url: `/api/policies/${policyId}/versions/upload`,
    headers: { ...multipart.headers, authorization: `Bearer ${token}` },
    payload: multipart.payload,
  });
  if (response.statusCode !== 202) {
    throw new Error(`Upload failed with ${response.statusCode}: ${response.body}`);
  }
  return response.json().data as { jobId: string; policyId: string; versionId: string; versionNumber: number };
}

export async function drainJobs(workerId = 'test-worker'): Promise<number> {
  let processed = 0;
  while (await processNextJob(workerId)) {
    processed += 1;
  }
  return processed;
}
