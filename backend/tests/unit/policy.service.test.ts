import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDatabase, getDatabase, openDatabase } from '../../src/database/connection.js';
import { runMigrations } from '../../src/database/init.js';
import { userRepository } from '../../src/repositories/user.repository.js';
import { createPolicySchema, createPolicyVersionSchema, listPoliciesQuerySchema } from '../../src/schemas/policy.schema.js';
import { policyService } from '../../src/services/policy.service.js';
import { publishTextVersion } from '../helpers/ingestion.js';

let adminId: string;

const emptyVersion = { original_filename: null, storage_path: null, file_hash: null };

function newPolicy(title = 'Information Security Policy') {
  return policyService.createPolicy({ title, description: null, category: 'SECURITY' }, adminId);
}

beforeEach(() => {
  runMigrations(openDatabase(':memory:'));
  adminId = randomUUID();
  userRepository.create({
    id: adminId,
    name: 'Admin',
    email: `${adminId}@example.com`,
    passwordHash: 'unused',
    role: 'ADMIN',
    isEmailVerified: true,
    now: Date.now(),
  });
});

afterAll(() => {
  closeDatabase();
});

describe('policyService.createPolicy', () => {
  it('creates an ACTIVE policy owned by the actor with no current version', () => {
    const policy = newPolicy();
    expect(policy).toMatchObject({
      title: 'Information Security Policy',
      status: 'ACTIVE',
      currentVersion: null,
      createdBy: { id: adminId, name: 'Admin' },
    });
    expect(new Date(policy.createdAt).toISOString()).toBe(policy.createdAt);
  });
});

describe('policyService.createVersion', () => {
  it('numbers versions sequentially starting at 1 with PENDING status', () => {
    const policy = newPolicy();
    const numbers = [1, 2, 3].map(
      () => policyService.createVersion(policy.id, { ...emptyVersion, original_filename: 'file.pdf' }, adminId),
    );
    expect(numbers.map((version) => version.versionNumber)).toEqual([1, 2, 3]);
    expect(numbers.every((version) => version.ingestionStatus === 'PENDING')).toBe(true);
  });

  it('keeps numbering independent per policy', () => {
    const first = newPolicy('First');
    const second = newPolicy('Second');
    policyService.createVersion(first.id, emptyVersion, adminId);
    policyService.createVersion(first.id, emptyVersion, adminId);
    expect(policyService.createVersion(second.id, emptyVersion, adminId).versionNumber).toBe(1);
  });

  it('throws POLICY_NOT_FOUND for an unknown policy and creates nothing', () => {
    expect(() => policyService.createVersion(randomUUID(), emptyVersion, adminId)).toThrow(
      expect.objectContaining({ statusCode: 404, code: 'POLICY_NOT_FOUND' }),
    );
    const count = getDatabase().prepare('SELECT COUNT(*) AS count FROM policy_versions').get() as { count: number };
    expect(count.count).toBe(0);
  });

  it('never replaces the current version with a pending one', async () => {
    const policy = newPolicy();
    const v1 = policyService.createVersion(policy.id, emptyVersion, adminId);
    await publishTextVersion(policy.id, v1.id);

    policyService.createVersion(policy.id, emptyVersion, adminId);

    expect(policyService.getPolicy(policy.id).currentVersion?.id).toBe(v1.id);
  });
});

describe('version publication', () => {
  it('publishes a READY version as current', async () => {
    const policy = newPolicy();
    const v1 = policyService.createVersion(policy.id, emptyVersion, adminId);

    const result = await publishTextVersion(policy.id, v1.id);

    expect(result.outcome).toBe('PUBLISHED');
    expect(policyService.getPolicy(policy.id).currentVersion).toMatchObject({ id: v1.id, versionNumber: 1, ingestionStatus: 'READY' });
  });

  it('keeps the highest READY version current when an older version finishes later', async () => {
    const policy = newPolicy();
    const v1 = policyService.createVersion(policy.id, emptyVersion, adminId);
    const v2 = policyService.createVersion(policy.id, emptyVersion, adminId);

    await publishTextVersion(policy.id, v2.id);
    const older = await publishTextVersion(policy.id, v1.id);

    expect(older.outcome).toBe('STORED');
    expect(policyService.getPolicy(policy.id).currentVersion?.id).toBe(v2.id);
  });
});

describe('policy schemas', () => {
  it('normalizes category case and rejects unknown categories', () => {
    expect(createPolicySchema.parse({ title: 'T', category: 'security' }).category).toBe('SECURITY');
    expect(createPolicySchema.safeParse({ title: 'T', category: 'MARKETING' }).success).toBe(false);
  });

  it('rejects client-controlled fields', () => {
    for (const extra of [{ status: 'ARCHIVED' }, { created_by: 'x' }, { current_version_id: 'x' }, { role: 'ADMIN' }]) {
      expect(createPolicySchema.safeParse({ title: 'T', category: 'SECURITY', ...extra }).success).toBe(false);
    }
    expect(createPolicyVersionSchema.safeParse({ version_number: 9 }).success).toBe(false);
    expect(createPolicyVersionSchema.safeParse({ ingestion_status: 'READY' }).success).toBe(false);
  });

  it('turns blank optional text into null', () => {
    expect(createPolicySchema.parse({ title: ' T ', description: '   ', category: 'HR' })).toEqual({
      title: 'T',
      description: null,
      category: 'HR',
    });
    expect(createPolicyVersionSchema.parse({})).toEqual(emptyVersion);
  });

  it('validates version metadata safely', () => {
    expect(createPolicyVersionSchema.safeParse({ original_filename: '../etc/passwd' }).success).toBe(false);
    expect(createPolicyVersionSchema.safeParse({ storage_path: '/etc/passwd' }).success).toBe(false);
    expect(createPolicyVersionSchema.safeParse({ storage_path: 'policies/../../secret' }).success).toBe(false);
    expect(createPolicyVersionSchema.safeParse({ file_hash: 'abc' }).success).toBe(false);
    expect(
      createPolicyVersionSchema.parse({ storage_path: 'policies/abc/v2.pdf', file_hash: 'A'.repeat(64) }),
    ).toMatchObject({ storage_path: 'policies/abc/v2.pdf', file_hash: 'a'.repeat(64) });
  });

  it('applies list query defaults and bounds', () => {
    expect(listPoliciesQuerySchema.parse({ page: '', limit: '', search: '', category: '', status: '' })).toEqual({
      page: 1,
      limit: 10,
    });
    expect(listPoliciesQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
    expect(listPoliciesQuerySchema.safeParse({ page: '0' }).success).toBe(false);
    expect(listPoliciesQuerySchema.safeParse({ status: 'DELETED' }).success).toBe(false);
  });
});
