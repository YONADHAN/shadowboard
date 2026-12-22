import { getDatabase } from '../database/connection.js';
import { STABLE_KEY_SQL, compareStable } from './stable-order.js';

export interface ChunkVector {
  chunkId: string;
  embedding: Float32Array;
}

export interface VectorMatch {
  chunkId: string;
  distance: number;
  stableKey: string;
}

interface VectorCandidate {
  chunkId: string;
  distance: number;
}

const CANDIDATE_MULTIPLIER = 4;

interface VectorIndexMetadataRow {
  model: string;
  dimensions: number;
}

export function ensureVectorIndex(model: string, dimensions: number): void {
  const db = getDatabase();
  const existing = db.prepare('SELECT model, dimensions FROM vector_index_metadata WHERE id = 1').get() as
    | VectorIndexMetadataRow
    | undefined;

  if (existing && (existing.model !== model || existing.dimensions !== dimensions)) {
    throw new Error(
      `The vector index was built with ${existing.model} (${existing.dimensions} dimensions) but the configured embedding model is ${model} (${dimensions} dimensions). Re-ingest documents into a new database or restore the original embedding configuration.`,
    );
  }

  if (!existing) {
    db.prepare('INSERT INTO vector_index_metadata (id, model, dimensions, created_at) VALUES (1, ?, ?, ?)').run(
      model,
      dimensions,
      Date.now(),
    );
  }

  db.exec(
    `CREATE VIRTUAL TABLE IF NOT EXISTS policy_chunk_vectors USING vec0(
       chunk_id TEXT PRIMARY KEY,
       embedding float[${Math.trunc(dimensions)}] distance_metric=cosine
     )`,
  );
}

export function addChunkVectors(vectors: ChunkVector[]): void {
  const insert = getDatabase().prepare('INSERT INTO policy_chunk_vectors (chunk_id, embedding) VALUES (?, ?)');
  for (const vector of vectors) {
    insert.run(vector.chunkId, vector.embedding);
  }
}

function deleteVectorsByChunkIds(chunkIds: string[]): number {
  const remove = getDatabase().prepare('DELETE FROM policy_chunk_vectors WHERE chunk_id = ?');
  let removed = 0;
  for (const chunkId of chunkIds) {
    removed += remove.run(chunkId).changes;
  }
  return removed;
}

export function removeVersionVectors(policyVersionId: string): number {
  const rows = getDatabase().prepare('SELECT id FROM policy_chunks WHERE policy_version_id = ?').all(policyVersionId) as Array<{
    id: string;
  }>;
  return deleteVectorsByChunkIds(rows.map((row) => row.id));
}

export function removePolicyVectors(policyId: string): number {
  const rows = getDatabase().prepare('SELECT id FROM policy_chunks WHERE policy_id = ?').all(policyId) as Array<{ id: string }>;
  return deleteVectorsByChunkIds(rows.map((row) => row.id));
}

export function countVectorsForVersion(policyVersionId: string): number {
  const row = getDatabase()
    .prepare(
      `SELECT COUNT(*) AS total
       FROM policy_chunk_vectors pv
       JOIN policy_chunks c ON c.id = pv.chunk_id
       WHERE c.policy_version_id = ?`,
    )
    .get(policyVersionId) as { total: number };
  return row.total;
}

export function searchVectorIndex(queryEmbedding: Float32Array, limit: number): VectorMatch[] {
  const candidates = getDatabase()
    .prepare(
      `SELECT chunk_id AS chunkId, distance
       FROM policy_chunk_vectors
       WHERE embedding MATCH ? AND k = ?
       ORDER BY distance`,
    )
    .all(queryEmbedding, limit * CANDIDATE_MULTIPLIER) as VectorCandidate[];

  if (candidates.length === 0) {
    return [];
  }

  const eligibleKey = getDatabase().prepare(
    `SELECT ${STABLE_KEY_SQL} AS stableKey
     FROM policy_chunks c
     JOIN policies p ON p.id = c.policy_id
     JOIN policy_versions v ON v.id = c.policy_version_id
     WHERE c.id = ?
       AND p.current_version_id = c.policy_version_id
       AND p.status = 'ACTIVE'
       AND p.deleted_at IS NULL
       AND v.ingestion_status = 'READY'`,
  );

  return candidates
    .flatMap((candidate) => {
      const row = eligibleKey.get(candidate.chunkId) as { stableKey: string } | undefined;
      return row ? [{ chunkId: candidate.chunkId, distance: candidate.distance, stableKey: row.stableKey }] : [];
    })
    .sort((left, right) => left.distance - right.distance || compareStable(left, right))
    .slice(0, limit);
}
