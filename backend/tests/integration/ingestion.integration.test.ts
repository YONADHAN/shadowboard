import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { embedder } from '../../src/intelligence/embedder.js';
import { countFtsRowsForVersion, searchFtsIndex } from '../../src/intelligence/fts-indexer.js';
import { countVectorsForVersion, searchVectorIndex } from '../../src/intelligence/vector-indexer.js';
import { ingestionJobRepository } from '../../src/repositories/ingestion-job.repository.js';
import { processClaimedJob } from '../../src/services/ingestion-pipeline.service.js';
import { processNextJob, recoverStaleJobs } from '../../src/services/ingestion-worker.js';
import { policyService } from '../../src/services/policy.service.js';
import { drainJobs, uploadPdf } from '../helpers/ingestion.js';
import { SECURITY_POLICY_PAGES, buildImageOnlyPdf, buildSecurityPolicyPdf, buildTextPdf } from '../helpers/pdf-fixtures.js';
import { createTestApp, createVerifiedAdmin, db, loginOk, registerAndVerify } from '../helpers/test-app.js';

let app: FastifyInstance;
let adminToken: string;
let adminId: string;
let userToken: string;
let policyId: string;

const UPDATED_POLICY_PAGES: string[][] = [
  [
    'Information Security Policy',
    'Version 3.0 - Effective July 2026',
    '1. Access Control',
    'SEC-1.1 Each worker must use a hardware security key for all company systems.',
    'SEC-1.2 Passwords alone are never sufficient for remote access to internal networks.',
    '2. Removable Media',
    'SEC-4.1 USB storage devices are blocked on all company laptops unless an exception is approved.',
  ],
];

function asAdmin() {
  return { authorization: `Bearer ${adminToken}` };
}

function jobRow(jobId: string) {
  return ingestionJobRepository.findById(jobId);
}

function versionStatus(versionId: string): string | undefined {
  return (db().prepare('SELECT ingestion_status FROM policy_versions WHERE id = ?').get(versionId) as { ingestion_status: string } | undefined)
    ?.ingestion_status;
}

function currentVersionId(): string | null {
  return (db().prepare('SELECT current_version_id FROM policies WHERE id = ?').get(policyId) as { current_version_id: string | null })
    .current_version_id;
}

function chunkCount(versionId: string): number {
  return (db().prepare('SELECT COUNT(*) AS count FROM policy_chunks WHERE policy_version_id = ?').get(versionId) as { count: number }).count;
}

function chunkIdFor(versionId: string, clauseIdentifier: string): string | undefined {
  return (
    db().prepare('SELECT id FROM policy_chunks WHERE policy_version_id = ? AND clause_identifier = ?').get(versionId, clauseIdentifier) as
      | { id: string }
      | undefined
  )?.id;
}

async function uploadAndProcess(pdf: Buffer, filename = 'policy.pdf') {
  const uploaded = await uploadPdf(app, adminToken, policyId, pdf, filename);
  await drainJobs();
  return uploaded;
}

async function embedQuery(text: string): Promise<Float32Array> {
  const [embedding] = await embedder.embedTexts([text]);
  if (!embedding) {
    throw new Error('No embedding returned');
  }
  return embedding;
}

beforeEach(async () => {
  app = await createTestApp();
  const admin = await createVerifiedAdmin(app, 'admin@example.com');
  adminId = admin.userId;
  adminToken = (await loginOk(app, 'admin@example.com')).accessToken;
  await registerAndVerify(app, 'user@example.com');
  userToken = (await loginOk(app, 'user@example.com')).accessToken;
  const created = await app.inject({
    method: 'POST',
    url: '/api/policies',
    headers: asAdmin(),
    payload: { title: 'Information Security Policy', category: 'SECURITY' },
  });
  policyId = created.json().data.id;
});

afterEach(async () => {
  vi.restoreAllMocks();
  await app.close();
});

describe('successful ingestion', () => {
  it('extracts, chunks, embeds, indexes and publishes an uploaded PDF', async () => {
    const uploaded = await uploadAndProcess(await buildSecurityPolicyPdf());

    const job = jobRow(uploaded.jobId);
    expect(job).toMatchObject({ status: 'COMPLETED', stage: 'PUBLISHED', attempts: 1, error_message: null, page_count: 2, empty_page_count: 0 });
    expect(job?.started_at).toEqual(expect.any(Number));
    expect(job?.completed_at).toEqual(expect.any(Number));
    expect(versionStatus(uploaded.versionId)).toBe('READY');
    expect(currentVersionId()).toBe(uploaded.versionId);

    const chunks = chunkCount(uploaded.versionId);
    expect(chunks).toBe(9);
    expect(job?.chunk_count).toBe(chunks);
    expect(countFtsRowsForVersion(uploaded.versionId)).toBe(chunks);
    expect(countVectorsForVersion(uploaded.versionId)).toBe(chunks);
    expect(db().prepare('SELECT COUNT(*) AS count FROM policy_version_pages WHERE policy_version_id = ?').get(uploaded.versionId)).toEqual({
      count: 2,
    });
  });

  it('stores raw and normalized page text separately', async () => {
    const uploaded = await uploadAndProcess(await buildSecurityPolicyPdf());
    const page = db()
      .prepare('SELECT raw_text, normalized_text FROM policy_version_pages WHERE policy_version_id = ? AND page_number = 1')
      .get(uploaded.versionId) as { raw_text: string; normalized_text: string };

    expect(page.raw_text).toContain('company email and remote\naccess to internal networks.');
    expect(page.normalized_text).toContain('company email and remote access to internal networks.');
  });

  it('makes the published chunks retrievable through BM25 and vector search', async () => {
    const uploaded = await uploadAndProcess(await buildSecurityPolicyPdf());
    const mfaChunk = chunkIdFor(uploaded.versionId, 'SEC-1.2');

    const keywordMatches = searchFtsIndex('multi-factor authentication for remote access', 5);
    expect(keywordMatches[0]?.chunkId).toBe(mfaChunk);
    expect(keywordMatches[0]?.score).toBeLessThan(0);

    const vectorMatches = searchVectorIndex(await embedQuery('multi-factor authentication for company email and remote access'), 3);
    expect(vectorMatches[0]?.chunkId).toBe(mfaChunk);
    expect(vectorMatches.every((match, index) => index === 0 || match.distance >= (vectorMatches[index - 1]?.distance ?? 0))).toBe(true);
  });

  it('replaces the indexed content when a newer version is published and keeps the old version history', async () => {
    const first = await uploadAndProcess(await buildSecurityPolicyPdf(), 'v1.pdf');
    const firstChunks = chunkCount(first.versionId);
    const second = await uploadAndProcess(await buildTextPdf(UPDATED_POLICY_PAGES), 'v2.pdf');

    expect(currentVersionId()).toBe(second.versionId);
    expect(versionStatus(first.versionId)).toBe('READY');
    expect(chunkCount(first.versionId)).toBe(firstChunks);
    expect(countFtsRowsForVersion(first.versionId)).toBe(0);
    expect(countVectorsForVersion(first.versionId)).toBe(0);
    expect(countFtsRowsForVersion(second.versionId)).toBe(chunkCount(second.versionId));
    expect(countVectorsForVersion(second.versionId)).toBe(chunkCount(second.versionId));

    expect(searchFtsIndex('shredded printed documents', 5)).toEqual([]);
    expect(searchFtsIndex('USB storage devices', 5)[0]?.chunkId).toBe(chunkIdFor(second.versionId, 'SEC-4.1'));
  });
});

describe('version details and chunk inspection APIs', () => {
  it('returns version details with the latest job, counts and current flag', async () => {
    const uploaded = await uploadAndProcess(await buildSecurityPolicyPdf());

    const response = await app.inject({ method: 'GET', url: `/api/policies/${policyId}/versions/${uploaded.versionId}`, headers: asAdmin() });

    expect(response.statusCode).toBe(200);
    expect(response.json().data).toMatchObject({
      id: uploaded.versionId,
      policyId,
      versionNumber: 1,
      ingestionStatus: 'READY',
      isCurrent: true,
      pageCount: 2,
      chunkCount: 9,
      latestJob: { id: uploaded.jobId, status: 'COMPLETED', stage: 'PUBLISHED', chunkCount: 9 },
    });
  });

  it('lists chunks in order with pagination and without embeddings', async () => {
    const uploaded = await uploadAndProcess(await buildSecurityPolicyPdf());
    const url = `/api/policies/${policyId}/versions/${uploaded.versionId}/chunks`;

    const firstPage = await app.inject({ method: 'GET', url: `${url}?page=1&limit=4`, headers: asAdmin() });
    const lastPage = await app.inject({ method: 'GET', url: `${url}?page=3&limit=4`, headers: asAdmin() });

    expect(firstPage.statusCode).toBe(200);
    const body = firstPage.json().data;
    expect(body.pagination).toMatchObject({ page: 1, limit: 4, total: 9, totalPages: 3, hasNextPage: true, hasPreviousPage: false });
    expect(body.items.map((chunk: { chunkIndex: number }) => chunk.chunkIndex)).toEqual([0, 1, 2, 3]);
    expect(body.items[2]).toMatchObject({
      clauseIdentifier: 'SEC-1.2',
      sectionTitle: '1. Access Control',
      pageStart: 1,
      pageEnd: 1,
      policyVersionId: uploaded.versionId,
    });
    expect(body.items[2]).not.toHaveProperty('embedding');
    expect(lastPage.json().data.items).toHaveLength(1);
  });

  it('validates parameters, hides versions of other policies and forbids normal users', async () => {
    const uploaded = await uploadAndProcess(await buildSecurityPolicyPdf());
    const otherPolicy = (
      await app.inject({ method: 'POST', url: '/api/policies', headers: asAdmin(), payload: { title: 'Other', category: 'HR' } })
    ).json().data;

    const wrongPolicy = await app.inject({ method: 'GET', url: `/api/policies/${otherPolicy.id}/versions/${uploaded.versionId}`, headers: asAdmin() });
    const missing = await app.inject({ method: 'GET', url: `/api/policies/${policyId}/versions/${randomUUID()}/chunks`, headers: asAdmin() });
    const invalid = await app.inject({ method: 'GET', url: `/api/policies/${policyId}/versions/not-a-uuid`, headers: asAdmin() });
    const badLimit = await app.inject({
      method: 'GET',
      url: `/api/policies/${policyId}/versions/${uploaded.versionId}/chunks?limit=1000`,
      headers: asAdmin(),
    });
    const forbidden = await app.inject({
      method: 'GET',
      url: `/api/policies/${policyId}/versions/${uploaded.versionId}/chunks`,
      headers: { authorization: `Bearer ${userToken}` },
    });

    expect(wrongPolicy.statusCode).toBe(404);
    expect(wrongPolicy.json().error.code).toBe('POLICY_VERSION_NOT_FOUND');
    expect(missing.statusCode).toBe(404);
    expect(invalid.statusCode).toBe(400);
    expect(badLimit.statusCode).toBe(400);
    expect(forbidden.statusCode).toBe(403);
  });
});

describe('failed ingestion', () => {
  it('fails an image-only PDF permanently without publishing it', async () => {
    const published = await uploadAndProcess(await buildSecurityPolicyPdf(), 'v1.pdf');
    const scanned = await uploadAndProcess(await buildImageOnlyPdf(2), 'scan.pdf');

    const job = jobRow(scanned.jobId);
    expect(job).toMatchObject({ status: 'FAILED', attempts: 1 });
    expect(job?.error_message).toContain('OCR');
    expect(versionStatus(scanned.versionId)).toBe('FAILED');
    expect(chunkCount(scanned.versionId)).toBe(0);
    expect(currentVersionId()).toBe(published.versionId);
    expect(countFtsRowsForVersion(published.versionId)).toBe(chunkCount(published.versionId));
  });

  it('retries transient embedding failures and fails after the attempt limit while keeping the previous version', async () => {
    const published = await uploadAndProcess(await buildSecurityPolicyPdf(), 'v1.pdf');
    const embedSpy = vi.spyOn(embedder, 'embedTexts').mockRejectedValue(new Error('model crashed at /secret/path/model.onnx'));

    const failing = await uploadAndProcess(await buildTextPdf(UPDATED_POLICY_PAGES), 'v2.pdf');

    expect(embedSpy).toHaveBeenCalledTimes(3);
    const job = jobRow(failing.jobId);
    expect(job).toMatchObject({ status: 'FAILED', attempts: 3, stage: 'EMBEDDING' });
    expect(job?.error_message).toBe('Processing failed during the embedding stage');
    expect(job?.error_message).not.toContain('/secret');
    expect(versionStatus(failing.versionId)).toBe('FAILED');
    expect(chunkCount(failing.versionId)).toBe(0);
    expect(countFtsRowsForVersion(failing.versionId)).toBe(0);
    expect(currentVersionId()).toBe(published.versionId);
    expect(searchFtsIndex('shredded printed documents', 5)).toHaveLength(1);
  });

  it('schedules a retry with the job back in PENDING after a transient failure', async () => {
    vi.spyOn(embedder, 'embedTexts').mockRejectedValueOnce(new Error('temporary failure'));
    const uploaded = await uploadPdf(app, adminToken, policyId, await buildSecurityPolicyPdf());

    expect(await processNextJob('worker-a')).toBe(true);

    expect(jobRow(uploaded.jobId)).toMatchObject({ status: 'PENDING', stage: 'QUEUED', attempts: 1, worker_id: null });
    expect(versionStatus(uploaded.versionId)).toBe('PENDING');

    await drainJobs();
    expect(jobRow(uploaded.jobId)).toMatchObject({ status: 'COMPLETED', attempts: 2, error_message: null });
  });

  it('can be retried manually by an admin after the cause is fixed', async () => {
    const embedSpy = vi.spyOn(embedder, 'embedTexts').mockRejectedValue(new Error('offline'));
    const uploaded = await uploadAndProcess(await buildSecurityPolicyPdf());
    expect(jobRow(uploaded.jobId)?.status).toBe('FAILED');
    embedSpy.mockRestore();

    const retry = await app.inject({ method: 'POST', url: `/api/ingestion/${uploaded.jobId}/retry`, headers: asAdmin() });
    expect(retry.statusCode).toBe(202);
    await drainJobs();

    expect(jobRow(uploaded.jobId)).toMatchObject({ status: 'COMPLETED', attempts: 1 });
    expect(currentVersionId()).toBe(uploaded.versionId);
    expect(chunkCount(uploaded.versionId)).toBe(9);
  });

  it('does not publish anything when the policy is deleted during processing', async () => {
    const realEmbed = embedder.embedTexts.bind(embedder);
    vi.spyOn(embedder, 'embedTexts').mockImplementation(async (texts) => {
      policyService.deletePolicy(policyId, adminId);
      return realEmbed(texts);
    });
    const uploaded = await uploadAndProcess(await buildSecurityPolicyPdf());

    expect(jobRow(uploaded.jobId)?.status).toBe('FAILED');
    expect(jobRow(uploaded.jobId)?.error_message).toBe('The policy was deleted before ingestion finished');
    expect(versionStatus(uploaded.versionId)).toBe('FAILED');
    expect(chunkCount(uploaded.versionId)).toBe(0);
    expect(countFtsRowsForVersion(uploaded.versionId)).toBe(0);
  });

  it('discards the work of a worker that lost its lease', async () => {
    const uploaded = await uploadPdf(app, adminToken, policyId, await buildSecurityPolicyPdf());
    const claimed = ingestionJobRepository.claimNext('worker-a', Date.now());
    if (!claimed) {
      throw new Error('expected a job');
    }
    const realEmbed = embedder.embedTexts.bind(embedder);
    vi.spyOn(embedder, 'embedTexts').mockImplementation(async (texts) => {
      db().prepare("UPDATE ingestion_jobs SET worker_id = 'worker-b' WHERE id = ?").run(uploaded.jobId);
      return realEmbed(texts);
    });

    expect(await processClaimedJob(claimed, 'worker-a')).toBeNull();
    expect(chunkCount(uploaded.versionId)).toBe(0);
    expect(currentVersionId()).toBeNull();
    expect(jobRow(uploaded.jobId)).toMatchObject({ status: 'PROCESSING', worker_id: 'worker-b' });
  });
});

describe('worker coordination and recovery', () => {
  it('never lets two workers claim the same job', async () => {
    await uploadPdf(app, adminToken, policyId, await buildSecurityPolicyPdf());
    const now = Date.now();

    const first = ingestionJobRepository.claimNext('worker-a', now);
    const second = ingestionJobRepository.claimNext('worker-b', now);

    expect(first?.worker_id).toBe('worker-a');
    expect(second).toBeUndefined();
  });

  it('processes every job exactly once with concurrent workers', async () => {
    const first = await uploadPdf(app, adminToken, policyId, await buildSecurityPolicyPdf(), 'v1.pdf');
    const second = await uploadPdf(app, adminToken, policyId, await buildTextPdf(UPDATED_POLICY_PAGES), 'v2.pdf');

    const processed = await Promise.all([drainJobs('worker-a'), drainJobs('worker-b')]);

    expect(processed[0] + processed[1]).toBe(2);
    expect(jobRow(first.jobId)?.status).toBe('COMPLETED');
    expect(jobRow(second.jobId)?.status).toBe('COMPLETED');
    expect(currentVersionId()).toBe(second.versionId);
    expect(chunkCount(first.versionId)).toBe(9);
    expect(countFtsRowsForVersion(first.versionId)).toBe(0);
    expect(countFtsRowsForVersion(second.versionId)).toBe(chunkCount(second.versionId));
  });

  it('re-queues a job interrupted by a crash and finishes it without duplicate chunks', async () => {
    const uploaded = await uploadPdf(app, adminToken, policyId, await buildSecurityPolicyPdf());
    expect(ingestionJobRepository.claimNext('crashed-worker', Date.now())?.id).toBe(uploaded.jobId);
    db().prepare('UPDATE ingestion_jobs SET heartbeat_at = ? WHERE id = ?').run(Date.now() - 3_600_000, uploaded.jobId);

    expect(recoverStaleJobs()).toEqual({ requeued: 1, failed: 0 });
    expect(jobRow(uploaded.jobId)).toMatchObject({ status: 'PENDING', worker_id: null });

    await drainJobs();
    expect(jobRow(uploaded.jobId)).toMatchObject({ status: 'COMPLETED', attempts: 2 });
    expect(chunkCount(uploaded.versionId)).toBe(9);
    expect(countFtsRowsForVersion(uploaded.versionId)).toBe(9);
    expect(countVectorsForVersion(uploaded.versionId)).toBe(9);
  });

  it('fails an interrupted job that has used all of its attempts', async () => {
    const uploaded = await uploadPdf(app, adminToken, policyId, await buildSecurityPolicyPdf());
    db()
      .prepare("UPDATE ingestion_jobs SET status = 'PROCESSING', attempts = 3, worker_id = 'gone', heartbeat_at = ? WHERE id = ?")
      .run(Date.now() - 3_600_000, uploaded.jobId);

    expect(recoverStaleJobs()).toEqual({ requeued: 0, failed: 1 });
    expect(jobRow(uploaded.jobId)?.status).toBe('FAILED');
    expect(versionStatus(uploaded.versionId)).toBe('FAILED');
  });

  it('does not touch jobs that are still heartbeating', async () => {
    await uploadPdf(app, adminToken, policyId, await buildSecurityPolicyPdf());
    ingestionJobRepository.claimNext('live-worker', Date.now());
    expect(recoverStaleJobs()).toEqual({ requeued: 0, failed: 0 });
  });
});

describe('index eligibility', () => {
  it('removes a deleted policy from both indexes', async () => {
    const uploaded = await uploadAndProcess(await buildSecurityPolicyPdf());

    const response = await app.inject({ method: 'DELETE', url: `/api/policies/${policyId}`, headers: asAdmin() });

    expect(response.json().data.removedIndexEntries).toBeGreaterThan(0);
    expect(countFtsRowsForVersion(uploaded.versionId)).toBe(0);
    expect(countVectorsForVersion(uploaded.versionId)).toBe(0);
    expect(searchFtsIndex('multi-factor authentication', 5)).toEqual([]);
    expect(chunkCount(uploaded.versionId)).toBe(9);
  });

  it('excludes inactive policies from search results', async () => {
    await uploadAndProcess(await buildSecurityPolicyPdf());
    db().prepare("UPDATE policies SET status = 'INACTIVE' WHERE id = ?").run(policyId);

    expect(searchFtsIndex('multi-factor authentication', 5)).toEqual([]);
    expect(searchVectorIndex(await embedQuery('multi-factor authentication'), 5)).toEqual([]);
  });

  it('never indexes pending or failed versions', async () => {
    const pending = await uploadPdf(app, adminToken, policyId, await buildSecurityPolicyPdf());
    expect(countFtsRowsForVersion(pending.versionId)).toBe(0);
    expect(searchFtsIndex(SECURITY_POLICY_PAGES[0]?.[3] ?? '', 5)).toEqual([]);
  });
});
