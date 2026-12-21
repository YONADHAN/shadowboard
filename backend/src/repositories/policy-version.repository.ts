import type { IngestionStatus } from '../config/constants.js';
import { getDatabase } from '../database/connection.js';
import type { PolicyVersionRow } from '../database/schema.js';

export interface CreatePolicyVersionInput {
  id: string;
  policyId: string;
  versionNumber: number;
  originalFilename: string | null;
  storagePath: string | null;
  fileHash: string | null;
  now: number;
}

export const policyVersionRepository = {
  nextVersionNumber(policyId: string): number {
    const row = getDatabase()
      .prepare('SELECT COALESCE(MAX(version_number), 0) + 1 AS next FROM policy_versions WHERE policy_id = ?')
      .get(policyId) as { next: number };
    return row.next;
  },

  create(input: CreatePolicyVersionInput): void {
    getDatabase()
      .prepare(
        `INSERT INTO policy_versions (id, policy_id, version_number, original_filename, storage_path, file_hash, ingestion_status, created_at)
         VALUES (@id, @policyId, @versionNumber, @originalFilename, @storagePath, @fileHash, 'PENDING', @now)`,
      )
      .run(input);
  },

  findById(id: string): PolicyVersionRow | undefined {
    return getDatabase().prepare('SELECT * FROM policy_versions WHERE id = ?').get(id) as PolicyVersionRow | undefined;
  },

  listByPolicy(policyId: string): PolicyVersionRow[] {
    return getDatabase()
      .prepare('SELECT * FROM policy_versions WHERE policy_id = ? ORDER BY version_number DESC')
      .all(policyId) as PolicyVersionRow[];
  },

  findLatestReady(policyId: string): PolicyVersionRow | undefined {
    return getDatabase()
      .prepare(
        `SELECT * FROM policy_versions
         WHERE policy_id = ? AND ingestion_status = 'READY'
         ORDER BY version_number DESC
         LIMIT 1`,
      )
      .get(policyId) as PolicyVersionRow | undefined;
  },

  updateIngestionStatus(id: string, status: IngestionStatus): boolean {
    const result = getDatabase().prepare('UPDATE policy_versions SET ingestion_status = ? WHERE id = ?').run(status, id);
    return result.changes === 1;
  },
};
