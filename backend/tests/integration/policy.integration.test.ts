import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { policyService } from '../../src/services/policy.service.js';
import { createTestApp, createVerifiedAdmin, db, loginOk, registerAndVerify } from '../helpers/test-app.js';

let app: FastifyInstance;
let adminToken: string;
let adminId: string;
let userToken: string;

const validPolicy = {
  title: 'Information Security Policy',
  description: 'Company information security guidelines',
  category: 'SECURITY',
};

function asAdmin() {
  return { authorization: `Bearer ${adminToken}` };
}

function asUser() {
  return { authorization: `Bearer ${userToken}` };
}

async function createPolicy(overrides: Partial<typeof validPolicy> = {}) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/policies',
    headers: asAdmin(),
    payload: { ...validPolicy, ...overrides },
  });
  expect(response.statusCode).toBe(201);
  return response.json().data as { id: string; title: string };
}

async function createVersion(policyId: string, payload: Record<string, unknown> = { original_filename: 'policy.pdf' }) {
  return app.inject({ method: 'POST', url: `/api/policies/${policyId}/versions`, headers: asAdmin(), payload });
}

beforeEach(async () => {
  app = await createTestApp();
  adminId = (await createVerifiedAdmin(app, 'admin@example.com')).userId;
  adminToken = (await loginOk(app, 'admin@example.com')).accessToken;
  await registerAndVerify(app, 'user@example.com');
  userToken = (await loginOk(app, 'user@example.com')).accessToken;
});

afterEach(async () => {
  await app.close();
});

describe('POST /api/policies', () => {
  it('lets an admin create a policy', async () => {
    const response = await app.inject({ method: 'POST', url: '/api/policies', headers: asAdmin(), payload: validPolicy });

    expect(response.statusCode).toBe(201);
    const body = response.json();
    expect(body).toMatchObject({
      success: true,
      data: {
        title: 'Information Security Policy',
        description: 'Company information security guidelines',
        category: 'SECURITY',
        status: 'ACTIVE',
        currentVersion: null,
        createdBy: { id: adminId, name: 'Test User' },
      },
    });
    expect(body.data.id).toMatch(/^[0-9a-f-]{36}$/);
    const row = db().prepare('SELECT created_by, current_version_id FROM policies WHERE id = ?').get(body.data.id);
    expect(row).toEqual({ created_by: adminId, current_version_id: null });
  });

  it('forbids a normal user from creating a policy', async () => {
    const response = await app.inject({ method: 'POST', url: '/api/policies', headers: asUser(), payload: validPolicy });

    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('FORBIDDEN');
    expect((db().prepare('SELECT COUNT(*) AS count FROM policies').get() as { count: number }).count).toBe(0);
  });

  it('requires authentication', async () => {
    const response = await app.inject({ method: 'POST', url: '/api/policies', payload: validPolicy });
    expect(response.statusCode).toBe(401);
  });

  it.each([
    ['missing title', { description: 'x', category: 'SECURITY' }, 'title'],
    ['blank title', { title: '   ', category: 'SECURITY' }, 'title'],
    ['missing category', { title: 'Policy' }, 'category'],
    ['unknown category', { title: 'Policy', category: 'MARKETING' }, 'category'],
    ['oversized title', { title: 'x'.repeat(201), category: 'SECURITY' }, 'title'],
  ])('rejects an invalid payload (%s)', async (_label, payload, field) => {
    const response = await app.inject({ method: 'POST', url: '/api/policies', headers: asAdmin(), payload });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
    expect(response.json().error.details[0].field).toBe(field);
  });

  it.each([['status', 'ARCHIVED'], ['created_by', 'someone'], ['current_version_id', 'x'], ['role', 'ADMIN']])(
    'rejects the client-controlled field %s',
    async (field, value) => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/policies',
        headers: asAdmin(),
        payload: { ...validPolicy, [field]: value },
      });
      expect(response.statusCode).toBe(400);
    },
  );
});

describe('GET /api/policies', () => {
  it('lets an admin list policies with pagination metadata', async () => {
    await createPolicy();

    const response = await app.inject({ method: 'GET', url: '/api/policies', headers: asAdmin() });

    expect(response.statusCode).toBe(200);
    expect(response.json().data).toMatchObject({
      items: [{ title: 'Information Security Policy', currentVersion: null }],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1, hasNextPage: false, hasPreviousPage: false },
    });
  });

  it('paginates and filters', async () => {
    for (let index = 1; index <= 12; index += 1) {
      await createPolicy({ title: `Security Standard ${index}` });
    }
    await createPolicy({ title: 'Data Privacy Policy', category: 'PRIVACY' });
    const archived = await createPolicy({ title: 'Legacy Privacy Notice', category: 'PRIVACY' });
    db().prepare("UPDATE policies SET status = 'ARCHIVED' WHERE id = ?").run(archived.id);

    const page2 = await app.inject({ method: 'GET', url: '/api/policies?page=2&limit=5', headers: asAdmin() });
    expect(page2.json().data.pagination).toEqual({
      page: 2,
      limit: 5,
      total: 14,
      totalPages: 3,
      hasNextPage: true,
      hasPreviousPage: true,
    });
    expect(page2.json().data.items).toHaveLength(5);

    const search = await app.inject({ method: 'GET', url: '/api/policies?search=standard&limit=100', headers: asAdmin() });
    expect(search.json().data.pagination.total).toBe(12);

    const category = await app.inject({ method: 'GET', url: '/api/policies?category=PRIVACY', headers: asAdmin() });
    expect(category.json().data.items.map((item: { title: string }) => item.title).sort()).toEqual([
      'Data Privacy Policy',
      'Legacy Privacy Notice',
    ]);

    const combined = await app.inject({
      method: 'GET',
      url: '/api/policies?category=PRIVACY&status=ARCHIVED&search=legacy',
      headers: asAdmin(),
    });
    expect(combined.json().data.items.map((item: { title: string }) => item.title)).toEqual(['Legacy Privacy Notice']);

    const empty = await app.inject({ method: 'GET', url: '/api/policies?search=&category=&status=', headers: asAdmin() });
    expect(empty.json().data.pagination.total).toBe(14);

    const beyond = await app.inject({ method: 'GET', url: '/api/policies?page=99', headers: asAdmin() });
    expect(beyond.json().data.items).toEqual([]);
  });

  it('rejects invalid query parameters', async () => {
    for (const query of ['page=0', 'limit=500', 'status=DELETED', 'category=NOPE', 'page=abc']) {
      const response = await app.inject({ method: 'GET', url: `/api/policies?${query}`, headers: asAdmin() });
      expect(response.statusCode, query).toBe(400);
    }
  });

  it('forbids a normal user', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/policies', headers: asUser() });
    expect(response.statusCode).toBe(403);
  });
});

describe('GET /api/policies/:id', () => {
  it('returns policy details', async () => {
    const policy = await createPolicy();

    const response = await app.inject({ method: 'GET', url: `/api/policies/${policy.id}`, headers: asAdmin() });

    expect(response.statusCode).toBe(200);
    expect(response.json().data).toMatchObject({ id: policy.id, title: validPolicy.title, currentVersion: null });
  });

  it('returns 404 for a missing policy', async () => {
    const response = await app.inject({ method: 'GET', url: `/api/policies/${randomUUID()}`, headers: asAdmin() });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('POLICY_NOT_FOUND');
  });

  it('rejects a malformed id', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/policies/not-a-uuid', headers: asAdmin() });
    expect(response.statusCode).toBe(400);
  });

  it('forbids a normal user', async () => {
    const policy = await createPolicy();
    const response = await app.inject({ method: 'GET', url: `/api/policies/${policy.id}`, headers: asUser() });
    expect(response.statusCode).toBe(403);
  });
});

describe('POST /api/policies/:id/versions', () => {
  it('lets an admin create a PENDING version', async () => {
    const policy = await createPolicy();

    const response = await createVersion(policy.id, {
      original_filename: 'information-security-v2.pdf',
      storage_path: null,
      file_hash: null,
    });

    expect(response.statusCode).toBe(201);
    expect(response.json().data).toMatchObject({
      policyId: policy.id,
      versionNumber: 1,
      originalFilename: 'information-security-v2.pdf',
      storagePath: null,
      fileHash: null,
      ingestionStatus: 'PENDING',
    });
  });

  it('increments version numbers', async () => {
    const policy = await createPolicy();
    const numbers: number[] = [];
    for (let index = 0; index < 3; index += 1) {
      numbers.push((await createVersion(policy.id)).json().data.versionNumber);
    }
    expect(numbers).toEqual([1, 2, 3]);
  });

  it('does not create duplicate version numbers under concurrent requests', async () => {
    const policy = await createPolicy();

    const responses = await Promise.all(Array.from({ length: 10 }, (_, index) => createVersion(policy.id, { original_filename: `v${index}.pdf` })));

    expect(responses.every((response) => response.statusCode === 201)).toBe(true);
    const numbers = responses.map((response) => response.json().data.versionNumber).sort((a: number, b: number) => a - b);
    expect(numbers).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const stored = db().prepare('SELECT version_number FROM policy_versions WHERE policy_id = ? ORDER BY version_number').all(policy.id);
    expect(stored).toHaveLength(10);
  });

  it('leaves historical versions unchanged', async () => {
    const policy = await createPolicy();
    await createVersion(policy.id, { original_filename: 'v1.pdf' });
    const before = db().prepare('SELECT * FROM policy_versions WHERE policy_id = ?').all(policy.id);

    await createVersion(policy.id, { original_filename: 'v2.pdf' });
    await createVersion(policy.id, { original_filename: 'v3.pdf' });

    const v1After = db().prepare('SELECT * FROM policy_versions WHERE policy_id = ? AND version_number = 1').get(policy.id);
    expect(v1After).toEqual(before[0]);
  });

  it('does not let a pending version become current or replace the published version', async () => {
    const policy = await createPolicy();
    const v1 = (await createVersion(policy.id, { original_filename: 'v1.pdf' })).json().data;

    const listedWhilePending = await app.inject({ method: 'GET', url: '/api/policies', headers: asAdmin() });
    expect(listedWhilePending.json().data.items[0].currentVersion).toBeNull();
    const detailWhilePending = await app.inject({ method: 'GET', url: `/api/policies/${policy.id}`, headers: asAdmin() });
    expect(detailWhilePending.json().data.currentVersion).toBeNull();

    policyService.completeVersionIngestion(v1.id);
    await createVersion(policy.id, { original_filename: 'v2.pdf' });

    const detail = await app.inject({ method: 'GET', url: `/api/policies/${policy.id}`, headers: asAdmin() });
    expect(detail.json().data.currentVersion).toMatchObject({ id: v1.id, versionNumber: 1, ingestionStatus: 'READY' });
    const listed = await app.inject({ method: 'GET', url: '/api/policies', headers: asAdmin() });
    expect(listed.json().data.items[0].currentVersion.versionNumber).toBe(1);
  });

  it('rejects client-supplied version numbers and statuses', async () => {
    const policy = await createPolicy();
    for (const payload of [{ version_number: 5 }, { ingestion_status: 'READY' }, { policy_id: randomUUID() }]) {
      const response = await createVersion(policy.id, payload);
      expect(response.statusCode).toBe(400);
    }
    expect(db().prepare('SELECT COUNT(*) AS count FROM policy_versions').get()).toEqual({ count: 0 });
  });

  it('rejects unsafe metadata', async () => {
    const policy = await createPolicy();
    const traversal = await createVersion(policy.id, { original_filename: '../../etc/passwd' });
    const absolute = await createVersion(policy.id, { storage_path: '/etc/passwd' });
    expect(traversal.statusCode).toBe(400);
    expect(absolute.statusCode).toBe(400);
  });

  it('returns 404 for a missing policy', async () => {
    const response = await createVersion(randomUUID());
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('POLICY_NOT_FOUND');
  });

  it('forbids a normal user', async () => {
    const policy = await createPolicy();
    const response = await app.inject({
      method: 'POST',
      url: `/api/policies/${policy.id}/versions`,
      headers: asUser(),
      payload: { original_filename: 'x.pdf' },
    });
    expect(response.statusCode).toBe(403);
    expect(db().prepare('SELECT COUNT(*) AS count FROM policy_versions').get()).toEqual({ count: 0 });
  });
});

describe('GET /api/policies/:id/versions', () => {
  it('lists versions newest first with status and timestamp', async () => {
    const policy = await createPolicy();
    await createVersion(policy.id, { original_filename: 'v1.pdf' });
    await createVersion(policy.id, { original_filename: 'v2.pdf' });

    const response = await app.inject({ method: 'GET', url: `/api/policies/${policy.id}/versions`, headers: asAdmin() });

    expect(response.statusCode).toBe(200);
    const versions = response.json().data as Array<{ versionNumber: number; ingestionStatus: string; createdAt: string }>;
    expect(versions.map((version) => version.versionNumber)).toEqual([2, 1]);
    expect(versions.every((version) => version.ingestionStatus === 'PENDING')).toBe(true);
    expect(versions.every((version) => !Number.isNaN(Date.parse(version.createdAt)))).toBe(true);
  });

  it('returns an empty array when the policy has no versions', async () => {
    const policy = await createPolicy();
    const response = await app.inject({ method: 'GET', url: `/api/policies/${policy.id}/versions`, headers: asAdmin() });
    expect(response.statusCode).toBe(200);
    expect(response.json().data).toEqual([]);
  });

  it('returns 404 for a missing policy', async () => {
    const response = await app.inject({ method: 'GET', url: `/api/policies/${randomUUID()}/versions`, headers: asAdmin() });
    expect(response.statusCode).toBe(404);
  });

  it('forbids a normal user', async () => {
    const policy = await createPolicy();
    const response = await app.inject({ method: 'GET', url: `/api/policies/${policy.id}/versions`, headers: asUser() });
    expect(response.statusCode).toBe(403);
  });

  it('requires authentication', async () => {
    const policy = await createPolicy();
    const response = await app.inject({ method: 'GET', url: `/api/policies/${policy.id}/versions` });
    expect(response.statusCode).toBe(401);
  });
});
