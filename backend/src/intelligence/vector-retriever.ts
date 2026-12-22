import { embedder, getEmbeddingDimensions } from './embedder.js';
import { searchVectorIndex } from './vector-indexer.js';

export interface VectorMatch {
  chunkId: string;
  rank: number;
  distance: number;
  stableKey: string;
}

export type VectorRetrievalFailure = 'EMBEDDING_FAILED' | 'DIMENSION_MISMATCH';

export class VectorRetrievalError extends Error {
  readonly reason: VectorRetrievalFailure;

  constructor(reason: VectorRetrievalFailure, message: string) {
    super(message);
    this.name = 'VectorRetrievalError';
    this.reason = reason;
  }
}

function assertDimensions(embedding: Float32Array): void {
  const expected = getEmbeddingDimensions();
  if (embedding.length !== expected) {
    throw new VectorRetrievalError(
      'DIMENSION_MISMATCH',
      `Query embedding has ${embedding.length} dimensions but the vector index expects ${expected}`,
    );
  }
}

export async function embedQuery(query: string): Promise<Float32Array> {
  let embeddings: Float32Array[];
  try {
    embeddings = await embedder.embedTexts([query], 'query');
  } catch (error) {
    throw new VectorRetrievalError('EMBEDDING_FAILED', error instanceof Error ? error.message : 'The embedding model failed');
  }
  const embedding = embeddings[0];
  if (!embedding) {
    throw new VectorRetrievalError('EMBEDDING_FAILED', 'The embedding model returned no embedding for the query');
  }
  assertDimensions(embedding);
  return embedding;
}

export async function embedQueries(queries: string[]): Promise<Float32Array[]> {
  if (queries.length === 0) {
    return [];
  }
  let embeddings: Float32Array[];
  try {
    embeddings = await embedder.embedTexts(queries, 'query');
  } catch (error) {
    throw new VectorRetrievalError('EMBEDDING_FAILED', error instanceof Error ? error.message : 'The embedding model failed');
  }
  if (embeddings.length !== queries.length) {
    throw new VectorRetrievalError('EMBEDDING_FAILED', 'The embedding model returned an unexpected number of embeddings');
  }
  embeddings.forEach(assertDimensions);
  return embeddings;
}

export function retrieveVectors(queryEmbedding: Float32Array, limit: number): VectorMatch[] {
  assertDimensions(queryEmbedding);
  return searchVectorIndex(queryEmbedding, limit).map((match, index) => ({
    chunkId: match.chunkId,
    rank: index + 1,
    distance: match.distance,
    stableKey: match.stableKey,
  }));
}
