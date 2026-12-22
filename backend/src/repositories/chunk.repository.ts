import { getDatabase } from '../database/connection.js';
import type { PolicyChunkRow } from '../database/schema.js';

export type NewPolicyChunk = Omit<PolicyChunkRow, 'created_at'>;

export interface ChunkEvidenceRow {
  chunk_id: string;
  policy_id: string;
  policy_version_id: string;
  policy_title: string;
  version_number: number;
  section_title: string | null;
  clause_identifier: string | null;
  page_start: number;
  page_end: number;
  content: string;
}

export const chunkRepository = {
  insert(chunk: NewPolicyChunk, now: number): void {
    getDatabase()
      .prepare(
        `INSERT INTO policy_chunks (
           id, policy_id, policy_version_id, chunk_index, content, section_title, clause_identifier,
           page_start, page_end, token_count, embedding, embedding_model, created_at
         ) VALUES (
           @id, @policy_id, @policy_version_id, @chunk_index, @content, @section_title, @clause_identifier,
           @page_start, @page_end, @token_count, @embedding, @embedding_model, @now
         )`,
      )
      .run({ ...chunk, now });
  },

  deleteForVersion(policyVersionId: string): number {
    return getDatabase().prepare('DELETE FROM policy_chunks WHERE policy_version_id = ?').run(policyVersionId).changes;
  },

  listForVersion(policyVersionId: string, limit: number, offset: number): PolicyChunkRow[] {
    return getDatabase()
      .prepare('SELECT * FROM policy_chunks WHERE policy_version_id = ? ORDER BY chunk_index LIMIT ? OFFSET ?')
      .all(policyVersionId, limit, offset) as PolicyChunkRow[];
  },

  countForVersion(policyVersionId: string): number {
    const row = getDatabase()
      .prepare('SELECT COUNT(*) AS total FROM policy_chunks WHERE policy_version_id = ?')
      .get(policyVersionId) as { total: number };
    return row.total;
  },

  findEligibleEvidence(chunkIds: string[]): ChunkEvidenceRow[] {
    if (chunkIds.length === 0) {
      return [];
    }
    return getDatabase()
      .prepare(
        `SELECT c.id AS chunk_id, c.policy_id, c.policy_version_id, p.title AS policy_title, v.version_number,
                c.section_title, c.clause_identifier, c.page_start, c.page_end, c.content
         FROM policy_chunks c
         JOIN policies p ON p.id = c.policy_id
         JOIN policy_versions v ON v.id = c.policy_version_id
         WHERE c.id IN (SELECT value FROM json_each(?))
           AND p.current_version_id = c.policy_version_id
           AND p.status = 'ACTIVE'
           AND p.deleted_at IS NULL
           AND v.ingestion_status = 'READY'`,
      )
      .all(JSON.stringify(chunkIds)) as ChunkEvidenceRow[];
  },
};
