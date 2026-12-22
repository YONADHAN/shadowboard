import { randomUUID } from 'node:crypto';
import { getDatabase, openDatabase } from '../../src/database/connection.js';
import { runMigrations } from '../../src/database/init.js';
import { userRepository } from '../../src/repositories/user.repository.js';
import { policyService } from '../../src/services/policy.service.js';
import { publishTextVersion } from './ingestion.js';

export const PASSWORD_POLICY_PAGES: string[][] = [
  [
    'Information Security Policy',
    '1. Account Security',
    'SEC-1.1 Employees must never share their passwords or account credentials with anyone, including colleagues.',
    'SEC-1.2 Multi-factor authentication is mandatory for email, VPN and all remote access.',
    '2. Incident Reporting',
    'SEC-2.1 Security incidents must be reported to the security team within one hour of discovery.',
  ],
];

export const EXPENSE_POLICY_PAGES: string[][] = [
  [
    'Financial Compliance Policy',
    '1. Expenses',
    'FIN-1.1 Employees must not approve their own expense claims; a line manager must approve every claim.',
    'FIN-1.2 Original receipts must be retained for eight years.',
  ],
];

export function setupRetrievalDatabase(): string {
  runMigrations(openDatabase(':memory:'));
  const adminId = randomUUID();
  userRepository.create({
    id: adminId,
    name: 'Admin',
    email: `${adminId}@example.com`,
    passwordHash: 'unused',
    role: 'ADMIN',
    isEmailVerified: true,
    now: Date.now(),
  });
  return adminId;
}

export async function createPublishedPolicy(adminId: string, title: string, pages: string[][]) {
  const policy = policyService.createPolicy({ title, description: null, category: 'SECURITY' }, adminId);
  const version = policyService.createVersion(policy.id, { original_filename: null, storage_path: null, file_hash: null }, adminId);
  await publishTextVersion(policy.id, version.id, pages);
  return { policyId: policy.id, versionId: version.id };
}

export async function publishNewVersion(adminId: string, policyId: string, pages: string[][]) {
  const version = policyService.createVersion(policyId, { original_filename: null, storage_path: null, file_hash: null }, adminId);
  await publishTextVersion(policyId, version.id, pages);
  return version.id;
}

export function chunkIdForClause(versionId: string, clauseIdentifier: string): string {
  const row = getDatabase()
    .prepare('SELECT id FROM policy_chunks WHERE policy_version_id = ? AND clause_identifier = ?')
    .get(versionId, clauseIdentifier) as { id: string } | undefined;
  if (!row) {
    throw new Error(`No chunk for clause ${clauseIdentifier}`);
  }
  return row.id;
}

export function setPolicyStatus(policyId: string, status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED'): void {
  getDatabase().prepare('UPDATE policies SET status = ? WHERE id = ?').run(status, policyId);
}
