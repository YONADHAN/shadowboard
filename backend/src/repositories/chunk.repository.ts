import { getDatabase } from '../database/connection.js';
import type { PolicyChunkRow } from '../database/schema.js';

export type NewPolicyChunk = Omit<PolicyChunkRow, 'created_at'>;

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
};
