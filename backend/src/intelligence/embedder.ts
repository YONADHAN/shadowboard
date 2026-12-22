import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import {
  assertProfileDimensions,
  getEmbeddingProfile,
  prepareEmbeddingInputs,
  type EmbeddingModelProfile,
  type EmbeddingPooling,
  type EmbeddingRole,
} from './embedding-models.js';

type FeatureExtractor = (
  texts: string[],
  options: { pooling: EmbeddingPooling; normalize: boolean },
) => Promise<{ dims: number[]; tolist: () => number[][] }>;

let localExtractorPromise: Promise<FeatureExtractor> | null = null;

export function getEmbeddingModelName(): string {
  return env.EMBEDDING_PROVIDER === 'hash' ? `hash-embedding-${env.EMBEDDING_DIMENSIONS}` : env.EMBEDDING_MODEL;
}

export function getEmbeddingDimensions(): number {
  return env.EMBEDDING_DIMENSIONS;
}

export function getActiveEmbeddingProfile(): EmbeddingModelProfile {
  return getEmbeddingProfile(env.EMBEDDING_MODEL);
}

async function loadLocalExtractor(): Promise<FeatureExtractor> {
  assertProfileDimensions(getActiveEmbeddingProfile(), env.EMBEDDING_DIMENSIONS);
  const transformers = await import('@huggingface/transformers');
  transformers.env.cacheDir = env.EMBEDDING_CACHE_DIR;
  const startedAt = Date.now();
  const extractor = await transformers.pipeline('feature-extraction', env.EMBEDDING_MODEL, { dtype: 'fp32' });
  logger.info({ model: env.EMBEDDING_MODEL, durationMs: Date.now() - startedAt }, 'Embedding model loaded');
  return extractor as unknown as FeatureExtractor;
}

function getLocalExtractor(): Promise<FeatureExtractor> {
  localExtractorPromise ??= loadLocalExtractor().catch((error: unknown) => {
    localExtractorPromise = null;
    throw error;
  });
  return localExtractorPromise;
}

async function embedWithLocalModel(texts: string[], role: EmbeddingRole): Promise<Float32Array[]> {
  const extractor = await getLocalExtractor();
  const profile = getActiveEmbeddingProfile();
  const inputs = prepareEmbeddingInputs(profile, texts, role);
  const embeddings: Float32Array[] = [];
  for (let start = 0; start < inputs.length; start += env.EMBEDDING_BATCH_SIZE) {
    const batch = inputs.slice(start, start + env.EMBEDDING_BATCH_SIZE);
    const output = await extractor(batch, { pooling: profile.pooling, normalize: profile.normalize });
    for (const row of output.tolist()) {
      embeddings.push(Float32Array.from(row));
    }
  }
  return embeddings;
}

function hashToken(token: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < token.length; index += 1) {
    hash ^= token.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

function normalizeVector(vector: Float32Array): Float32Array {
  let sumOfSquares = 0;
  for (const value of vector) {
    sumOfSquares += value * value;
  }
  if (sumOfSquares === 0) {
    vector[0] = 1;
    return vector;
  }
  const length = Math.sqrt(sumOfSquares);
  return vector.map((value) => value / length);
}

export function createHashEmbedding(text: string, dimensions: number): Float32Array {
  const vector = new Float32Array(dimensions);
  const tokens = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  for (const token of tokens) {
    const hash = hashToken(token);
    const position = hash % dimensions;
    vector[position] = (vector[position] ?? 0) + (hash & 1 ? 1 : -1);
  }
  return normalizeVector(vector);
}

function assertDimensions(embeddings: Float32Array[], expectedCount: number): void {
  if (embeddings.length !== expectedCount) {
    throw new Error(`Embedding model returned ${embeddings.length} vectors for ${expectedCount} texts`);
  }
  for (const embedding of embeddings) {
    if (embedding.length !== env.EMBEDDING_DIMENSIONS) {
      throw new Error(
        `Embedding model returned ${embedding.length} dimensions but EMBEDDING_DIMENSIONS is ${env.EMBEDDING_DIMENSIONS}`,
      );
    }
  }
}

export const embedder = {
  async embedTexts(texts: string[], role: EmbeddingRole = 'passage'): Promise<Float32Array[]> {
    if (texts.length === 0) {
      return [];
    }
    const embeddings =
      env.EMBEDDING_PROVIDER === 'hash'
        ? texts.map((text) => createHashEmbedding(text, env.EMBEDDING_DIMENSIONS))
        : await embedWithLocalModel(texts, role);
    assertDimensions(embeddings, texts.length);
    return embeddings;
  },
};
