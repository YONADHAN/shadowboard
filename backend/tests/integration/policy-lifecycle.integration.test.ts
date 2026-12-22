import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ingestionJobRepository } from '../../src/repositories/ingestion-job.repository.js';
import { createTestApp, createVerifiedAdmin, db, loginOk, registerAndVerify } from '../helpers/test-app.js';

let app: FastifyInstance;
let adminToken: string;
let userToken: string;

function asAdmin() {
  return { authorization: `Bearer ${adminToken}` };
}

async function createPolicy(title = 'Information Security Policy') {
  const response = await app.inject({
    method: 'POST',
    url: '/api/policies',
    headers: asAdmin(),
    payload: { title, description: 'Original description', category: 'SECURITY' },
  });
  expect(response.statusCode).toBe(201);
  return response.json().data as { id: string; updatedAt: string };
}

beforeEach(async () => {
  app = await createTestApp();
  await createVerifiedAdmin(app, 'admin@example.com');
  adminToken = (await loginOk(app, 'admin@example.com')).accessToken;
  await registerAndVerify(app, 'user@example.com');
  userToken = (await loginOk(app, 'user@example.com')).accessToken;
});

afterEach(async () => {
  await app.close();
});

describe('PATCH /api/policies/:id', () => {
  it('updates title, description and category and bumps updated_at', async () => {
    const policy = await createPolicy();
    await new Promise((resolve) => setTimeout(resolve, 5));

    const response = await app.inject({
      method: 'PATCH',
      url: `/api/policies/${policy.id}`,
      headers: asAdmin(),
      payload: { title: 'Information Security Standard', description: '', category: 'compliance' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data).toMatchObject({
      id: policy.id,
      title: 'Information Security Standard',
      description: null,
      category: 'COMPLIANCE',
      status: 'ACTIVE',
    });
    expect(Date.parse(response.json().data.updatedAt)).toBeGreaterThan(Date.parse(policy.updatedAt));
  });

  it('supports partial updates', async () => {
    const policy = await createPolicy();

    const response = await app.inject({
      method: 'PATCH',
      url: `/api/policies/${policy.id}`,
      headers: asAdmin(),
      payload: { title: 'Renamed' },
    });

    expect(response.json().data).toMatchObject({ title: 'Renamed', description: 'Original description', category: 'SECURITY' });
  });

  it('leaves historical versions unchanged', async () => {
    const policy = await createPolicy();
    await app.inject({
      method: 'POST',
      url: `/api/policies/${policy.id}/versions`,
      headers: asAdmin(),
      payload: { original_filename: 'v1.pdf' },
    });
    const before = db().prepare('SELECT * FROM policy_versions WHERE policy_id = ?').all(policy.id);

    await app.inject({ method: 'PATCH', url: `/api/policies/${policy.id}`, headers: asAdmin(), payload: { title: 'Changed' } });

    expect(db().prepare('SELECT * FROM policy_versions WHERE policy_id = ?').all(policy.id)).toEqual(before);
  });

  it.each([
    ['empty body', {}],
    ['blank title', { title: '  ' }],
    ['unknown category', { category: 'MARKETING' }],
    ['status', { status: 'ARCHIVED' }],
    ['created_by', { created_by: 'someone' }],
    ['current_version_id', { current_version_id: randomUUID() }],
    ['deleted_at', { deleted_at: 1 }],
  ])('rejects an invalid update (%s)', async (_label, payload) => {
    const policy = await createPolicy();
    const response = await app.inject({ method: 'PATCH', url: `/api/policies/${policy.id}`, headers: asAdmin(), payload });
    expect(response.statusCode).toBe(400);
  });

  it('returns 404 for a missing policy', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/policies/${randomUUID()}`,
      headers: asAdmin(),
      payload: { title: 'Nope' },
    });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('POLICY_NOT_FOUND');
  });

  it('forbids a normal user', async () => {
    const policy = await createPolicy();
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/policies/${policy.id}`,
      headers: { authorization: `Bearer ${userToken}` },
      payload: { title: 'Hijacked' },
    });
    expect(response.statusCode).toBe(403);
  });
});

describe('DELETE /api/policies/:id', () => {
  it('soft-deletes the policy and hides it from every policy endpoint', async () => {
    const policy = await createPolicy();
    const other = await createPolicy('Other Policy');

    const response = await app.inject({ method: 'DELETE', url: `/api/policies/${policy.id}`, headers: asAdmin() });

    expect(response.statusCode).toBe(200);
    expect(response.json().data).toMatchObject({ id: policy.id, removedIndexEntries: 0 });
    const row = db().prepare('SELECT deleted_at FROM policies WHERE id = ?').get(policy.id) as { deleted_at: number | null };
    expect(row.deleted_at).not.toBeNull();

    const list = await app.inject({ method: 'GET', url: '/api/policies', headers: asAdmin() });
    expect(list.json().data.items.map((item: { id: string }) => item.id)).toEqual([other.id]);
    expect(list.json().data.pagination.total).toBe(1);

    for (const url of [`/api/policies/${policy.id}`, `/api/policies/${policy.id}/versions`]) {
      const hidden = await app.inject({ method: 'GET', url, headers: asAdmin() });
      expect(hidden.statusCode, url).toBe(404);
    }
    const patch = await app.inject({ method: 'PATCH', url: `/api/policies/${policy.id}`, headers: asAdmin(), payload: { title: 'x' } });
    expect(patch.statusCode).toBe(404);
    const version = await app.inject({
      method: 'POST',
      url: `/api/policies/${policy.id}/versions`,
      headers: asAdmin(),
      payload: { original_filename: 'x.pdf' },
    });
    expect(version.statusCode).toBe(404);
  });

  it('keeps version history in the database for audit', async () => {
    const policy = await createPolicy();
    await app.inject({
      method: 'POST',
      url: `/api/policies/${policy.id}/versions`,
      headers: asAdmin(),
      payload: { original_filename: 'v1.pdf' },
    });

    await app.inject({ method: 'DELETE', url: `/api/policies/${policy.id}`, headers: asAdmin() });

    expect(db().prepare('SELECT COUNT(*) AS count FROM policy_versions WHERE policy_id = ?').get(policy.id)).toEqual({ count: 1 });
  });

  it('fails unfinished ingestion jobs and versions of the deleted policy', async () => {
    const policy = await createPolicy();
    const versionResponse = await app.inject({
      method: 'POST',
      url: `/api/policies/${policy.id}/versions`,
      headers: asAdmin(),
      payload: { original_filename: 'v1.pdf' },
    });
    const versionId = versionResponse.json().data.id as string;
    const jobId = randomUUID();
    ingestionJobRepository.create(jobId, versionId, Date.now());

    await app.inject({ method: 'DELETE', url: `/api/policies/${policy.id}`, headers: asAdmin() });

    expect(ingestionJobRepository.findById(jobId)).toMatchObject({
      status: 'FAILED',
      error_message: 'The policy was deleted before ingestion finished',
    });
    expect(db().prepare('SELECT ingestion_status FROM policy_versions WHERE id = ?').get(versionId)).toEqual({
      ingestion_status: 'FAILED',
    });
  });

  it('returns 404 when deleting twice or deleting a missing policy', async () => {
    const policy = await createPolicy();
    await app.inject({ method: 'DELETE', url: `/api/policies/${policy.id}`, headers: asAdmin() });

    const again = await app.inject({ method: 'DELETE', url: `/api/policies/${policy.id}`, headers: asAdmin() });
    const missing = await app.inject({ method: 'DELETE', url: `/api/policies/${randomUUID()}`, headers: asAdmin() });

    expect(again.statusCode).toBe(404);
    expect(missing.statusCode).toBe(404);
  });

  it('forbids a normal user', async () => {
    const policy = await createPolicy();
    const response = await app.inject({
      method: 'DELETE',
      url: `/api/policies/${policy.id}`,
      headers: { authorization: `Bearer ${userToken}` },
    });
    expect(response.statusCode).toBe(403);
    expect(db().prepare('SELECT deleted_at FROM policies WHERE id = ?').get(policy.id)).toEqual({ deleted_at: null });
  });
});
