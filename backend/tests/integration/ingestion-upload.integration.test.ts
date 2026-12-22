import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ingestionJobRepository } from '../../src/repositories/ingestion-job.repository.js';
import { resolveStoragePath } from '../../src/utils/file-storage.js';
import { buildMultipartFile } from '../helpers/multipart.js';
import { buildBlankPdf, buildSecurityPolicyPdf } from '../helpers/pdf-fixtures.js';
import { createTestApp, createVerifiedAdmin, db, loginOk, registerAndVerify } from '../helpers/test-app.js';

let app: FastifyInstance;
let adminToken: string;
let userToken: string;
let policyId: string;

function asAdmin() {
  return { authorization: `Bearer ${adminToken}` };
}

async function upload(content: Buffer, filename = 'security-policy.pdf', mimeType = 'application/pdf', token = adminToken, targetPolicyId = policyId) {
  const multipart = buildMultipartFile(content, filename, mimeType);
  return app.inject({
    method: 'POST',
    url: `/api/policies/${targetPolicyId}/versions/upload`,
    headers: { ...multipart.headers, authorization: `Bearer ${token}` },
    payload: multipart.payload,
  });
}

function versionCount(): number {
  return (db().prepare('SELECT COUNT(*) AS count FROM policy_versions WHERE policy_id = ?').get(policyId) as { count: number }).count;
}

function tempFiles(): string[] {
  const tempDir = resolveStoragePath('tmp/placeholder').replace(/placeholder$/, '');
  return existsSync(tempDir) ? readdirSync(tempDir) : [];
}

beforeEach(async () => {
  app = await createTestApp();
  await createVerifiedAdmin(app, 'admin@example.com');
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
  await app.close();
});

describe('POST /api/policies/:id/versions/upload', () => {
  it('accepts a valid PDF, stores it safely and queues an ingestion job', async () => {
    const pdf = await buildSecurityPolicyPdf();

    const response = await upload(pdf, '../../etc/Security Policy.pdf');

    expect(response.statusCode).toBe(202);
    const body = response.json();
    expect(body).toMatchObject({
      success: true,
      message: 'Policy document uploaded successfully',
      data: { policyId, versionNumber: 1, status: 'PENDING' },
    });

    const version = db().prepare('SELECT * FROM policy_versions WHERE id = ?').get(body.data.versionId) as {
      storage_path: string;
      file_hash: string;
      original_filename: string;
      ingestion_status: string;
    };
    expect(version.ingestion_status).toBe('PENDING');
    expect(version.original_filename).toBe('Security Policy.pdf');
    expect(version.storage_path).toBe(`policies/${policyId}/${body.data.versionId}.pdf`);
    expect(version.file_hash).toBe(createHash('sha256').update(pdf).digest('hex'));
    expect(readFileSync(resolveStoragePath(version.storage_path)).equals(pdf)).toBe(true);

    expect(ingestionJobRepository.findById(body.data.jobId)).toMatchObject({
      policy_version_id: body.data.versionId,
      status: 'PENDING',
      attempts: 0,
    });
    expect(tempFiles()).toEqual([]);
  });

  it('forbids a non-admin from uploading', async () => {
    const response = await upload(await buildSecurityPolicyPdf(), 'policy.pdf', 'application/pdf', userToken);
    expect(response.statusCode).toBe(403);
    expect(versionCount()).toBe(0);
  });

  it.each([
    ['a non-PDF extension', 'policy.docx', 'application/pdf'],
    ['a non-PDF MIME type', 'policy.pdf', 'text/plain'],
  ])('rejects %s', async (_label, filename, mimeType) => {
    const response = await upload(await buildSecurityPolicyPdf(), filename, mimeType);
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('INVALID_FILE');
    expect(versionCount()).toBe(0);
  });

  it('rejects a file whose content is not a PDF even when it claims to be one', async () => {
    const response = await upload(Buffer.from('This is plain text pretending to be a PDF'));
    expect(response.statusCode).toBe(400);
    expect(response.json().error.message).toBe('The file content is not a PDF');
    expect(versionCount()).toBe(0);
    expect(tempFiles()).toEqual([]);
  });

  it('rejects a corrupted PDF', async () => {
    const response = await upload(Buffer.from('%PDF-1.7\nthis is not a real pdf structure at all'));
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('INVALID_FILE');
    expect(versionCount()).toBe(0);
  });

  it('rejects files larger than the configured limit and leaves nothing behind', async () => {
    const oversized = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(1024 * 1024 + 10, 0x20)]);

    const response = await upload(oversized);

    expect(response.statusCode).toBe(413);
    expect(response.json().error.code).toBe('FILE_TOO_LARGE');
    expect(versionCount()).toBe(0);
    expect(tempFiles()).toEqual([]);
  });

  it('rejects a duplicate upload of the same document', async () => {
    const pdf = await buildSecurityPolicyPdf();
    await upload(pdf);

    const duplicate = await upload(pdf, 'renamed.pdf');

    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json().error.code).toBe('DUPLICATE_DOCUMENT');
    expect(versionCount()).toBe(1);
  });

  it('assigns increasing version numbers to different documents', async () => {
    const first = await upload(await buildSecurityPolicyPdf());
    const second = await upload(await buildBlankPdf(2));
    expect(first.json().data.versionNumber).toBe(1);
    expect(second.json().data.versionNumber).toBe(2);
  });

  it('requires a multipart request with a file field', async () => {
    const json = await app.inject({
      method: 'POST',
      url: `/api/policies/${policyId}/versions/upload`,
      headers: asAdmin(),
      payload: { file: 'nope' },
    });
    expect(json.statusCode).toBe(400);

    const wrongField = buildMultipartFile(await buildSecurityPolicyPdf(), 'policy.pdf', 'application/pdf', 'document');
    const wrongFieldResponse = await app.inject({
      method: 'POST',
      url: `/api/policies/${policyId}/versions/upload`,
      headers: { ...wrongField.headers, ...asAdmin() },
      payload: wrongField.payload,
    });
    expect(wrongFieldResponse.statusCode).toBe(400);
  });

  it('returns 404 for a missing or deleted policy', async () => {
    const missing = await upload(await buildSecurityPolicyPdf(), 'policy.pdf', 'application/pdf', adminToken, randomUUID());
    expect(missing.statusCode).toBe(404);

    await app.inject({ method: 'DELETE', url: `/api/policies/${policyId}`, headers: asAdmin() });
    const deleted = await upload(await buildSecurityPolicyPdf());
    expect(deleted.statusCode).toBe(404);
  });
});

describe('GET /api/ingestion/:jobId and POST /api/ingestion/:jobId/retry', () => {
  it('returns the job status', async () => {
    const uploaded = (await upload(await buildSecurityPolicyPdf())).json().data;

    const response = await app.inject({ method: 'GET', url: `/api/ingestion/${uploaded.jobId}`, headers: asAdmin() });

    expect(response.statusCode).toBe(200);
    expect(response.json().data).toMatchObject({
      id: uploaded.jobId,
      policyId,
      policyVersionId: uploaded.versionId,
      versionNumber: 1,
      status: 'PENDING',
      stage: 'QUEUED',
      attempts: 0,
      errorMessage: null,
    });
  });

  it('returns 404 for an unknown job and forbids normal users', async () => {
    const missing = await app.inject({ method: 'GET', url: `/api/ingestion/${randomUUID()}`, headers: asAdmin() });
    expect(missing.statusCode).toBe(404);
    expect(missing.json().error.code).toBe('INGESTION_JOB_NOT_FOUND');

    const uploaded = (await upload(await buildSecurityPolicyPdf())).json().data;
    const forbidden = await app.inject({
      method: 'GET',
      url: `/api/ingestion/${uploaded.jobId}`,
      headers: { authorization: `Bearer ${userToken}` },
    });
    expect(forbidden.statusCode).toBe(403);
  });

  it('refuses to retry a job that has not failed', async () => {
    const uploaded = (await upload(await buildSecurityPolicyPdf())).json().data;

    const response = await app.inject({ method: 'POST', url: `/api/ingestion/${uploaded.jobId}/retry`, headers: asAdmin() });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('INGESTION_JOB_NOT_RETRYABLE');
  });

  it('re-queues a failed job and its version', async () => {
    const uploaded = (await upload(await buildSecurityPolicyPdf())).json().data;
    db().prepare("UPDATE ingestion_jobs SET status = 'FAILED', attempts = 3, error_message = 'boom' WHERE id = ?").run(uploaded.jobId);
    db().prepare("UPDATE policy_versions SET ingestion_status = 'FAILED' WHERE id = ?").run(uploaded.versionId);

    const response = await app.inject({ method: 'POST', url: `/api/ingestion/${uploaded.jobId}/retry`, headers: asAdmin() });

    expect(response.statusCode).toBe(202);
    expect(response.json().data).toMatchObject({ status: 'PENDING', attempts: 0, errorMessage: null });
    expect(db().prepare('SELECT ingestion_status FROM policy_versions WHERE id = ?').get(uploaded.versionId)).toEqual({
      ingestion_status: 'PENDING',
    });
  });
});
