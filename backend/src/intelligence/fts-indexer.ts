import { getDatabase } from '../database/connection.js';
import { extractQueryTerms } from './query-terms.js';
import { STABLE_KEY_SQL } from './stable-order.js';

export interface FtsChunk {
  chunkId: string;
  policyId: string;
  policyVersionId: string;
  content: string;
  sectionTitle: string | null;
  clauseIdentifier: string | null;
}

export interface FtsMatch {
  chunkId: string;
  score: number;
  stableKey: string;
}

const MAX_QUERY_TERMS = 32;

export function buildFtsQuery(text: string): string | null {
  const terms = extractQueryTerms(text).slice(0, MAX_QUERY_TERMS);
  if (terms.length === 0) {
    return null;
  }
  return terms.map((term) => `"${term}"`).join(' OR ');
}

export function addChunksToFtsIndex(chunks: FtsChunk[]): void {
  const insert = getDatabase().prepare(
    `INSERT INTO policy_chunks_fts (content, section_title, clause_identifier, chunk_id, policy_id, policy_version_id)
     VALUES (@content, @sectionTitle, @clauseIdentifier, @chunkId, @policyId, @policyVersionId)`,
  );
  for (const chunk of chunks) {
    insert.run(chunk);
  }
}

export function removeVersionFromFtsIndex(policyVersionId: string): number {
  return getDatabase().prepare('DELETE FROM policy_chunks_fts WHERE policy_version_id = ?').run(policyVersionId).changes;
}

export function removePolicyFromFtsIndex(policyId: string): number {
  return getDatabase().prepare('DELETE FROM policy_chunks_fts WHERE policy_id = ?').run(policyId).changes;
}

export function countFtsRowsForVersion(policyVersionId: string): number {
  const row = getDatabase()
    .prepare('SELECT COUNT(*) AS total FROM policy_chunks_fts WHERE policy_version_id = ?')
    .get(policyVersionId) as { total: number };
  return row.total;
}

export function searchFtsIndex(queryText: string, limit: number): FtsMatch[] {
  const ftsQuery = buildFtsQuery(queryText);
  if (!ftsQuery) {
    return [];
  }
  const rows = getDatabase()
    .prepare(
      `SELECT f.chunk_id AS chunkId, bm25(policy_chunks_fts) AS score, ${STABLE_KEY_SQL} AS stableKey
       FROM policy_chunks_fts f
       JOIN policy_chunks c ON c.id = f.chunk_id
       JOIN policies p ON p.id = c.policy_id
       JOIN policy_versions v ON v.id = c.policy_version_id
       WHERE policy_chunks_fts MATCH @ftsQuery
         AND p.current_version_id = c.policy_version_id
         AND p.status = 'ACTIVE'
         AND p.deleted_at IS NULL
         AND v.ingestion_status = 'READY'
       ORDER BY score, stableKey, f.chunk_id
       LIMIT @limit`,
    )
    .all({ ftsQuery, limit }) as FtsMatch[];
  return rows;
}
