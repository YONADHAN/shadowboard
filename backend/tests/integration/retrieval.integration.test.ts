import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { embedder } from '../../src/intelligence/embedder.js';
import { policyService } from '../../src/services/policy.service.js';
import { logger } from '../../src/utils/logger.js';
import { publishTextVersion } from '../helpers/ingestion.js';
import { createTestApp, createVerifiedAdmin, db, loginOk, registerAndVerify } from '../helpers/test-app.js';
import { EMPLOYEE_CODE_OF_CONDUCT, FINANCIAL_COMPLIANCE_POLICY, INFORMATION_SECURITY_POLICY, type SamplePolicy } from '../evaluation/sample-policies.js';

let app: FastifyInstance;

const PASSWORD_QUERY = 'Employees must never share their passwords or login credentials with colleagues';

async function setup(options: { rateLimitEnabled?: boolean } = {}) {
  app = await createTestApp(options);
  const { userId: adminId } = await createVerifiedAdmin(app, 'admin@example.com');
  await registerAndVerify(app, 'user@example.com');
  const userToken = (await loginOk(app, 'user@example.com')).accessToken;
  return { adminId, userToken };
}

async function publish(adminId: string, sample: SamplePolicy) {
  const policy = policyService.createPolicy({ title: sample.title, description: null, category: sample.category }, adminId);
  const version = policyService.createVersion(policy.id, { original_filename: null, storage_path: null, file_hash: null }, adminId);
  await publishTextVersion(policy.id, version.id, sample.pages);
  return { policyId: policy.id, versionId: version.id };
}

function search(token: string | null, payload: unknown) {
  return app.inject({
    method: 'POST',
    url: '/api/retrieval/search',
    headers: token ? { authorization: `Bearer ${token}` } : {},
    payload: payload as Record<string, unknown>,
  });
}

afterEach(async () => {
  vi.restoreAllMocks();
  await app.close();
});

describe('POST /api/retrieval/search', () => {
  it('requires authentication', async () => {
    await setup();
    const response = await search(null, { query: PASSWORD_QUERY });
    expect(response.statusCode).toBe(401);
  });

  it('returns ranked hybrid evidence with citations for a normal user', async () => {
    const { adminId, userToken } = await setup();
    const security = await publish(adminId, INFORMATION_SECURITY_POLICY);
    await publish(adminId, FINANCIAL_COMPLIANCE_POLICY);

    const response = await search(userToken, { query: `  ${PASSWORD_QUERY}  `, limit: 5 });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.success).toBe(true);
    expect(body.data.status).toBe('EVIDENCE_FOUND');
    expect(body.data.query).toBe(PASSWORD_QUERY);
    const top = body.data.results[0];
    expect(top).toMatchObject({
      policyId: security.policyId,
      policyVersionId: security.versionId,
      policyTitle: 'Information Security Policy',
      policyVersionNumber: 1,
      sectionTitle: '2. Passwords and Authentication',
      clauseIdentifier: 'SEC-2.1',
      pageStart: 1,
      pageEnd: 1,
      bm25Rank: 1,
      vectorRank: 1,
    });
    expect(top.content).toContain('must never share their passwords');
    expect(top.bm25Score).toBeLessThan(0);
    expect(top.vectorDistance).toBeGreaterThanOrEqual(0);
    expect(top.rrfScore).toBeCloseTo(2 / 61, 10);
    expect(top).not.toHaveProperty('embedding');
    expect(body.data.results.length).toBeLessThanOrEqual(5);
    expect(body.data.results.map((result: { rrfScore: number }) => result.rrfScore)).toEqual(
      [...body.data.results.map((result: { rrfScore: number }) => result.rrfScore)].sort((left: number, right: number) => right - left),
    );
    expect(body.data.metadata).toMatchObject({
      gateReason: expect.any(String),
      embeddingModel: 'hash-embedding-384',
      rrfK: 60,
      bm25ResultCount: expect.any(Number),
      vectorResultCount: expect.any(Number),
      fusedResultCount: expect.any(Number),
      durationMs: expect.any(Number),
    });
    expect(JSON.stringify(body)).not.toContain('embedding"');
  });

  it('abstains when the policies do not cover the query', async () => {
    const { adminId, userToken } = await setup();
    await publish(adminId, INFORMATION_SECURITY_POLICY);
    await publish(adminId, EMPLOYEE_CODE_OF_CONDUCT);

    const response = await search(userToken, { query: 'What is the recipe for chicken biryani?' });

    expect(response.statusCode).toBe(200);
    expect(response.json().data).toMatchObject({ status: 'INSUFFICIENT_EVIDENCE', results: [] });
  });

  it('abstains when no policies are published', async () => {
    const { userToken } = await setup();
    const response = await search(userToken, { query: PASSWORD_QUERY });
    expect(response.json().data).toMatchObject({ status: 'INSUFFICIENT_EVIDENCE', results: [], metadata: { gateReason: 'NO_RESULTS' } });
  });

  it('only cites the current version of a policy', async () => {
    const { adminId, userToken } = await setup();
    const security = await publish(adminId, INFORMATION_SECURITY_POLICY);
    const v2 = policyService.createVersion(security.policyId, { original_filename: null, storage_path: null, file_hash: null }, adminId);
    await publishTextVersion(security.policyId, v2.id, [
      [
        '2. Passwords and Authentication',
        'SEC-2.1 Employees must never share their passwords or login credentials with colleagues, contractors or vendors.',
      ],
    ]);

    const response = await search(userToken, { query: PASSWORD_QUERY });

    const results = response.json().data.results as Array<{ policyVersionId: string; policyVersionNumber: number }>;
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((result) => result.policyVersionId === v2.id && result.policyVersionNumber === 2)).toBe(true);
  });

  it('never returns evidence from deleted policies', async () => {
    const { adminId, userToken } = await setup();
    const security = await publish(adminId, INFORMATION_SECURITY_POLICY);
    await publish(adminId, FINANCIAL_COMPLIANCE_POLICY);
    policyService.deletePolicy(security.policyId, adminId);

    const response = await search(userToken, { query: PASSWORD_QUERY });

    const results = response.json().data.results as Array<{ policyId: string }>;
    expect(results.every((result) => result.policyId !== security.policyId)).toBe(true);
  });

  it.each([
    [{ query: '' }],
    [{ query: '   ' }],
    [{ query: 'ab' }],
    [{ query: '?!?!' }],
    [{ query: 'a'.repeat(2001) }],
    [{ query: 42 }],
    [{}],
    [{ query: PASSWORD_QUERY, limit: 0 }],
    [{ query: PASSWORD_QUERY, limit: 21 }],
    [{ query: PASSWORD_QUERY, limit: 2.5 }],
    [{ query: PASSWORD_QUERY, limit: '5' }],
    [{ query: PASSWORD_QUERY, policyId: 'x' }],
  ])('rejects invalid request %#', async (payload) => {
    const { userToken } = await setup();
    const response = await search(userToken, payload);
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects oversized request bodies', async () => {
    const { userToken } = await setup();
    const response = await search(userToken, { query: 'a'.repeat(20 * 1024) });
    expect(response.statusCode).toBe(413);
  });

  it('returns 503 without internal details when the embedding model fails', async () => {
    const { adminId, userToken } = await setup();
    await publish(adminId, INFORMATION_SECURITY_POLICY);
    vi.spyOn(embedder, 'embedTexts').mockRejectedValue(new Error('onnx crashed at /home/secret/models/model.onnx'));

    const response = await search(userToken, { query: PASSWORD_QUERY });

    expect(response.statusCode).toBe(503);
    expect(response.json().error.code).toBe('RETRIEVAL_UNAVAILABLE');
    expect(response.body).not.toContain('/home/secret');
    expect(response.body).not.toContain('onnx');
  });

  it('rate limits searches per user', async () => {
    const { userToken } = await setup({ rateLimitEnabled: true });
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 31; attempt += 1) {
      statuses.push((await search(userToken, { query: PASSWORD_QUERY })).statusCode);
    }
    expect(statuses.slice(0, 30).every((status) => status === 200)).toBe(true);
    expect(statuses[30]).toBe(429);
  });
});

describe('multi-query retrieval', () => {
  const NARRATIVE = 'A colleague shared his password and account details with a vendor so the vendor could log in.';

  it('searches with the original query plus a concept formulation and returns each chunk once', async () => {
    const { adminId, userToken } = await setup();
    await publish(adminId, INFORMATION_SECURITY_POLICY);
    await publish(adminId, FINANCIAL_COMPLIANCE_POLICY);

    const response = await search(userToken, { query: NARRATIVE, limit: 20 });

    expect(response.statusCode).toBe(200);
    const data = response.json().data;
    expect(data.query).toBe(NARRATIVE);
    expect(data.metadata.expansionMode).toBe('multi');
    expect(data.metadata.queryVariantCount).toBe(2);
    const chunkIds = data.results.map((item: { chunkId: string }) => item.chunkId);
    expect(new Set(chunkIds).size).toBe(chunkIds.length);
    expect(JSON.stringify(data)).not.toContain('individual account suppliers');
  });

  it('uses only the original query when no compliance concepts are found', async () => {
    const { adminId, userToken } = await setup();
    await publish(adminId, INFORMATION_SECURITY_POLICY);

    const response = await search(userToken, { query: PASSWORD_QUERY });

    expect(response.json().data.metadata.queryVariantCount).toBe(1);
  });

  it('never returns superseded versions through any query formulation', async () => {
    const { adminId, userToken } = await setup();
    const security = await publish(adminId, INFORMATION_SECURITY_POLICY);
    const version = policyService.createVersion(security.policyId, { original_filename: null, storage_path: null, file_hash: null }, adminId);
    await publishTextVersion(security.policyId, version.id, INFORMATION_SECURITY_POLICY.pages);

    const response = await search(userToken, { query: NARRATIVE, limit: 20 });

    const versions = new Set(response.json().data.results.map((item: { policyVersionId: string }) => item.policyVersionId));
    expect([...versions].every((id) => id === version.id)).toBe(true);
  });

  it('returns 503 without internal details when keyword retrieval fails', async () => {
    const { adminId, userToken } = await setup();
    await publish(adminId, INFORMATION_SECURITY_POLICY);
    db().exec('DROP TABLE policy_chunks_fts');

    const response = await search(userToken, { query: NARRATIVE });

    expect(response.statusCode).toBe(503);
    expect(response.json().error.code).toBe('RETRIEVAL_UNAVAILABLE');
    expect(response.body).not.toContain('policy_chunks_fts');
  });

  it('returns 503 without internal details when vector retrieval fails', async () => {
    const { adminId, userToken } = await setup();
    await publish(adminId, INFORMATION_SECURITY_POLICY);
    db().exec('DROP TABLE policy_chunk_vectors');

    const response = await search(userToken, { query: NARRATIVE });

    expect(response.statusCode).toBe(503);
    expect(response.json().error.code).toBe('RETRIEVAL_UNAVAILABLE');
    expect(response.body).not.toContain('policy_chunk_vectors');
  });

  it('embeds all formulations in a single batch', async () => {
    const { adminId, userToken } = await setup();
    await publish(adminId, INFORMATION_SECURITY_POLICY);
    const embed = vi.spyOn(embedder, 'embedTexts');

    await search(userToken, { query: NARRATIVE });

    expect(embed).toHaveBeenCalledTimes(1);
    expect(embed.mock.calls[0]?.[0]).toHaveLength(2);
  });

  it('logs retrieval counts without the query text or generated formulations', async () => {
    const { adminId, userToken } = await setup();
    await publish(adminId, INFORMATION_SECURITY_POLICY);
    const info = vi.spyOn(logger, 'info');

    await search(userToken, { query: NARRATIVE });

    const call = info.mock.calls.find((entry) => entry[1] === 'Policy retrieval completed');
    expect(call?.[0]).toMatchObject({ expansionMode: 'multi', queryVariantCount: 2, conceptCount: 3 });
    expect(call?.[0]).toHaveProperty('gateRejectedCount');
    expect(call?.[0]).toHaveProperty('embeddingDurationMs');
    const logged = JSON.stringify(info.mock.calls);
    expect(logged).not.toContain('vendor could log in');
    expect(logged).not.toContain('individual account');
  });
});
