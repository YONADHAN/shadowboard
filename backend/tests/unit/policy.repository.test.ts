import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDatabase, getDatabase, openDatabase } from '../../src/database/connection.js';
import { runMigrations } from '../../src/database/init.js';
import { policyVersionRepository } from '../../src/repositories/policy-version.repository.js';
import { policyRepository } from '../../src/repositories/policy.repository.js';
import { userRepository } from '../../src/repositories/user.repository.js';

let adminId: string;

function createPolicy(title = 'Information Security Policy', category = 'SECURITY'): string {
  const id = randomUUID();
  policyRepository.create({ id, title, description: null, category, status: 'ACTIVE', createdBy: adminId, now: Date.now() });
  return id;
}

function createVersion(policyId: string, versionNumber: number, filename: string | null = `v${versionNumber}.pdf`): string {
  const id = randomUUID();
  policyVersionRepository.create({
    id,
    policyId,
    versionNumber,
    originalFilename: filename,
    storagePath: null,
    fileHash: null,
    now: Date.now(),
  });
  return id;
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

describe('policies table integrity', () => {
  it('stores a policy with no current version', () => {
    const id = createPolicy();
    expect(policyRepository.findById(id)).toMatchObject({ status: 'ACTIVE', current_version_id: null, created_by: adminId });
  });

  it('requires created_by to reference an existing user', () => {
    expect(() =>
      policyRepository.create({
        id: randomUUID(),
        title: 'Orphan',
        description: null,
        category: 'SECURITY',
        status: 'ACTIVE',
        createdBy: randomUUID(),
        now: Date.now(),
      }),
    ).toThrow(/FOREIGN KEY/);
  });

  it('rejects unknown statuses and blank titles', () => {
    const insert = getDatabase().prepare(
      `INSERT INTO policies (id, title, category, status, created_by, created_at, updated_at) VALUES (?, ?, 'SECURITY', ?, ?, 1, 1)`,
    );
    expect(() => insert.run(randomUUID(), 'Valid', 'PUBLISHED', adminId)).toThrow(/CHECK/);
    expect(() => insert.run(randomUUID(), '   ', 'ACTIVE', adminId)).toThrow(/CHECK/);
  });
});

describe('policy_versions table integrity', () => {
  it('enforces unique version numbers per policy', () => {
    const policyId = createPolicy();
    createVersion(policyId, 1);
    expect(() => createVersion(policyId, 1)).toThrow(/UNIQUE/);
  });

  it('allows the same version number on different policies', () => {
    createVersion(createPolicy('A'), 1);
    expect(() => createVersion(createPolicy('B'), 1)).not.toThrow();
  });

  it('requires the parent policy to exist', () => {
    expect(() => createVersion(randomUUID(), 1)).toThrow(/FOREIGN KEY/);
  });

  it('rejects version numbers below 1', () => {
    expect(() => createVersion(createPolicy(), 0)).toThrow(/CHECK/);
  });

  it('computes the next version number sequentially', () => {
    const policyId = createPolicy();
    expect(policyVersionRepository.nextVersionNumber(policyId)).toBe(1);
    createVersion(policyId, 1);
    createVersion(policyId, 2);
    expect(policyVersionRepository.nextVersionNumber(policyId)).toBe(3);
  });

  it('makes version metadata immutable while allowing ingestion status changes', () => {
    const policyId = createPolicy();
    const versionId = createVersion(policyId, 1, 'original.pdf');
    const db = getDatabase();

    expect(() => db.prepare("UPDATE policy_versions SET original_filename = 'tampered.pdf' WHERE id = ?").run(versionId)).toThrow(
      /immutable/,
    );
    expect(() => db.prepare('UPDATE policy_versions SET version_number = 7 WHERE id = ?').run(versionId)).toThrow(/immutable/);
    expect(() => db.prepare("UPDATE policy_versions SET file_hash = 'abc' WHERE id = ?").run(versionId)).toThrow(/immutable/);
    expect(policyVersionRepository.updateIngestionStatus(versionId, 'PROCESSING')).toBe(true);
    expect(policyVersionRepository.findById(versionId)).toMatchObject({
      original_filename: 'original.pdf',
      version_number: 1,
      ingestion_status: 'PROCESSING',
    });
  });

  it('prevents deleting versions', () => {
    const versionId = createVersion(createPolicy(), 1);
    expect(() => getDatabase().prepare('DELETE FROM policy_versions WHERE id = ?').run(versionId)).toThrow(/cannot be deleted/);
  });

  it('lists versions newest first', () => {
    const policyId = createPolicy();
    createVersion(policyId, 1);
    createVersion(policyId, 2);
    createVersion(policyId, 3);
    expect(policyVersionRepository.listByPolicy(policyId).map((version) => version.version_number)).toEqual([3, 2, 1]);
  });
});

describe('current version integrity', () => {
  it('rejects a current version that is not READY', () => {
    const policyId = createPolicy();
    const versionId = createVersion(policyId, 1);
    expect(() => policyRepository.setCurrentVersion(policyId, versionId, Date.now())).toThrow(/READY/);
    expect(policyRepository.findById(policyId)?.current_version_id).toBeNull();
  });

  it('accepts a READY version of the same policy', () => {
    const policyId = createPolicy();
    const versionId = createVersion(policyId, 1);
    policyVersionRepository.updateIngestionStatus(versionId, 'READY');
    expect(policyRepository.setCurrentVersion(policyId, versionId, Date.now())).toBe(true);
    expect(policyRepository.findWithRelationsById(policyId)).toMatchObject({ cv_id: versionId, cv_version_number: 1 });
  });

  it('rejects a READY version that belongs to a different policy', () => {
    const policyA = createPolicy('A');
    const policyB = createPolicy('B');
    const versionOfB = createVersion(policyB, 1);
    policyVersionRepository.updateIngestionStatus(versionOfB, 'READY');
    expect(() => policyRepository.setCurrentVersion(policyA, versionOfB, Date.now())).toThrow(/FOREIGN KEY/);
  });

  it('rejects a current version id that does not exist', () => {
    const policyId = createPolicy();
    expect(() => policyRepository.setCurrentVersion(policyId, randomUUID(), Date.now())).toThrow();
  });

  it('keeps the current version READY', () => {
    const policyId = createPolicy();
    const versionId = createVersion(policyId, 1);
    policyVersionRepository.updateIngestionStatus(versionId, 'READY');
    policyRepository.setCurrentVersion(policyId, versionId, Date.now());
    expect(() => policyVersionRepository.updateIngestionStatus(versionId, 'FAILED')).toThrow(/must remain READY/);
  });
});

describe('policy listing queries', () => {
  it('filters by search, category and status with parameterized, escaped search', () => {
    createPolicy('Information Security Policy', 'SECURITY');
    createPolicy('Data Privacy Policy', 'PRIVACY');
    createPolicy('100% Remote Work Policy', 'HR');
    const archived = createPolicy('Legacy Security Standard', 'SECURITY');
    getDatabase().prepare("UPDATE policies SET status = 'ARCHIVED' WHERE id = ?").run(archived);

    expect(policyRepository.count({})).toBe(4);
    expect(policyRepository.count({ search: 'security' })).toBe(2);
    expect(policyRepository.count({ search: '%' })).toBe(1);
    expect(policyRepository.count({ search: "' OR 1=1 --" })).toBe(0);
    expect(policyRepository.count({ category: 'SECURITY' })).toBe(2);
    expect(policyRepository.count({ category: 'SECURITY', status: 'ACTIVE' })).toBe(1);
    expect(policyRepository.list({ status: 'ARCHIVED' }, 10, 0).map((row) => row.title)).toEqual(['Legacy Security Standard']);
  });

  it('paginates newest first', () => {
    for (let index = 1; index <= 5; index += 1) {
      createPolicy(`Policy ${index}`);
    }
    expect(policyRepository.list({}, 2, 0).map((row) => row.title)).toEqual(['Policy 5', 'Policy 4']);
    expect(policyRepository.list({}, 2, 4).map((row) => row.title)).toEqual(['Policy 1']);
  });
});
