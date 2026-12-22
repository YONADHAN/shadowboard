import { describe, expect, it } from 'vitest';
import { createHashEmbedding, embedder, getEmbeddingDimensions, getEmbeddingModelName } from '../../src/intelligence/embedder.js';

function cosine(left: Float32Array, right: Float32Array): number {
  return left.reduce((total, value, index) => total + value * (right[index] ?? 0), 0);
}

function norm(vector: Float32Array): number {
  return Math.sqrt(vector.reduce((total, value) => total + value * value, 0));
}

describe('hash embeddings', () => {
  it('produce deterministic unit vectors with the configured dimensions', () => {
    const first = createHashEmbedding('Confidential data must be encrypted at rest.', 384);
    const second = createHashEmbedding('Confidential data must be encrypted at rest.', 384);

    expect(first).toHaveLength(384);
    expect(Array.from(first)).toEqual(Array.from(second));
    expect(norm(first)).toBeCloseTo(1, 5);
  });

  it('never return a zero vector, even for empty text', () => {
    const empty = createHashEmbedding('', 16);
    expect(norm(empty)).toBeCloseTo(1, 5);
  });

  it('place texts that share words closer than unrelated texts', () => {
    const base = createHashEmbedding('multi-factor authentication for remote access', 384);
    const related = createHashEmbedding('remote access requires multi-factor authentication', 384);
    const unrelated = createHashEmbedding('printed documents must be shredded', 384);
    expect(cosine(base, related)).toBeGreaterThan(cosine(base, unrelated));
  });
});

describe('embedder', () => {
  it('uses the hash provider in tests and reports its model name and dimensions', () => {
    expect(getEmbeddingModelName()).toBe('hash-embedding-384');
    expect(getEmbeddingDimensions()).toBe(384);
  });

  it('returns one embedding per text in order', async () => {
    const texts = ['first clause', 'second clause', 'third clause'];
    const embeddings = await embedder.embedTexts(texts);

    expect(embeddings).toHaveLength(3);
    embeddings.forEach((embedding, index) => {
      expect(Array.from(embedding)).toEqual(Array.from(createHashEmbedding(texts[index] ?? '', 384)));
    });
  });

  it('returns nothing for no input', async () => {
    expect(await embedder.embedTexts([])).toEqual([]);
  });
});
