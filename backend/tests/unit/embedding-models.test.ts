import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EMBEDDING_MODEL_PROFILES,
  assertProfileDimensions,
  getEmbeddingProfile,
  prepareEmbeddingInputs,
} from '../../src/intelligence/embedding-models.js';

interface ExtractorCall {
  texts: string[];
  options: { pooling: string; normalize: boolean };
}

const fake = vi.hoisted(() => ({
  calls: [] as ExtractorCall[],
  loads: [] as { model: string; options: unknown }[],
  dimensions: 384,
  failLoad: false,
  failInference: false,
}));

vi.mock('@huggingface/transformers', () => ({
  env: { cacheDir: '' },
  pipeline: async (_task: string, model: string, options: unknown) => {
    fake.loads.push({ model, options });
    if (fake.failLoad) {
      throw new Error('could not download model');
    }
    return async (texts: string[], options: { pooling: string; normalize: boolean }) => {
      fake.calls.push({ texts, options });
      if (fake.failInference) {
        throw new Error('onnx runtime failure');
      }
      const rows = texts.map((_, index) => Array.from({ length: fake.dimensions }, (_value, position) => (position === index % fake.dimensions ? 1 : 0)));
      return { dims: [texts.length, fake.dimensions], tolist: () => rows };
    };
  },
}));

async function loadEmbedder(model: string, dimensions = 384) {
  vi.resetModules();
  const { env } = await import('../../src/config/env.js');
  Object.assign(env, { EMBEDDING_PROVIDER: 'local', EMBEDDING_MODEL: model, EMBEDDING_DIMENSIONS: dimensions });
  return import('../../src/intelligence/embedder.js');
}

describe('embedding model profiles', () => {
  it('documents the identity, dimensions and preprocessing of every benchmarked model', () => {
    expect(EMBEDDING_MODEL_PROFILES.map((profile) => [profile.id, profile.dimensions, profile.pooling])).toEqual([
      ['Xenova/all-MiniLM-L6-v2', 384, 'mean'],
      ['Xenova/bge-small-en-v1.5', 384, 'cls'],
      ['Xenova/e5-small-v2', 384, 'mean'],
    ]);
    expect(EMBEDDING_MODEL_PROFILES.every((profile) => profile.normalize)).toBe(true);
  });

  it('leaves MiniLM inputs untouched for both roles', () => {
    const profile = getEmbeddingProfile('Xenova/all-MiniLM-L6-v2');
    expect(prepareEmbeddingInputs(profile, ['a b'], 'query')).toEqual(['a b']);
    expect(prepareEmbeddingInputs(profile, ['a b'], 'passage')).toEqual(['a b']);
  });

  it('adds the BGE retrieval instruction to queries only', () => {
    const profile = getEmbeddingProfile('Xenova/bge-small-en-v1.5');
    expect(prepareEmbeddingInputs(profile, ['shared login'], 'query')).toEqual([
      'Represent this sentence for searching relevant passages: shared login',
    ]);
    expect(prepareEmbeddingInputs(profile, ['SEC-2.4 Accounts must not be shared.'], 'passage')).toEqual([
      'SEC-2.4 Accounts must not be shared.',
    ]);
  });

  it('adds the E5 query and passage prefixes', () => {
    const profile = getEmbeddingProfile('Xenova/e5-small-v2');
    expect(prepareEmbeddingInputs(profile, ['shared login'], 'query')).toEqual(['query: shared login']);
    expect(prepareEmbeddingInputs(profile, ['clause'], 'passage')).toEqual(['passage: clause']);
  });

  it('falls back to mean pooling without prefixes for an unknown model', () => {
    const profile = getEmbeddingProfile('someone/custom-model');
    expect(profile).toMatchObject({ id: 'someone/custom-model', dimensions: null, pooling: 'mean', queryPrefix: '', passagePrefix: '' });
    expect(() => assertProfileDimensions(profile, 1024)).not.toThrow();
  });

  it('rejects a configured dimension that does not match a known model', () => {
    expect(() => assertProfileDimensions(getEmbeddingProfile('Xenova/e5-small-v2'), 768)).toThrow(/384 dimensions but EMBEDDING_DIMENSIONS is 768/);
  });
});

describe('local embedder preprocessing', () => {
  beforeEach(() => {
    fake.calls.length = 0;
    fake.loads.length = 0;
    fake.dimensions = 384;
    fake.failLoad = false;
    fake.failInference = false;
  });

  afterEach(() => {
    vi.resetModules();
  });

  it('keeps MiniLM on mean pooling with normalisation and no prefix', async () => {
    const { embedder } = await loadEmbedder('Xenova/all-MiniLM-L6-v2');
    await embedder.embedTexts(['a passage']);
    await embedder.embedTexts(['a query'], 'query');
    expect(fake.calls).toEqual([
      { texts: ['a passage'], options: { pooling: 'mean', normalize: true } },
      { texts: ['a query'], options: { pooling: 'mean', normalize: true } },
    ]);
    expect(fake.loads).toEqual([{ model: 'Xenova/all-MiniLM-L6-v2', options: { dtype: 'fp32' } }]);
  });

  it('uses CLS pooling and the query instruction for BGE', async () => {
    const { embedder } = await loadEmbedder('Xenova/bge-small-en-v1.5');
    await embedder.embedTexts(['who approves expenses'], 'query');
    await embedder.embedTexts(['FIN-1.1 Expense claims must be approved.']);
    expect(fake.calls).toEqual([
      { texts: ['Represent this sentence for searching relevant passages: who approves expenses'], options: { pooling: 'cls', normalize: true } },
      { texts: ['FIN-1.1 Expense claims must be approved.'], options: { pooling: 'cls', normalize: true } },
    ]);
  });

  it('defaults to the passage role so ingestion gets E5 passage prefixes', async () => {
    const { embedder } = await loadEmbedder('Xenova/e5-small-v2');
    await embedder.embedTexts(['clause text']);
    await embedder.embedTexts(['incident text'], 'query');
    expect(fake.calls.map((call) => call.texts)).toEqual([['passage: clause text'], ['query: incident text']]);
  });

  it('embeds queries through the vector retriever with the query role', async () => {
    await loadEmbedder('Xenova/e5-small-v2');
    const { embedQueries } = await import('../../src/intelligence/vector-retriever.js');
    const embeddings = await embedQueries(['first', 'second']);
    expect(embeddings).toHaveLength(2);
    expect(fake.calls.map((call) => call.texts)).toEqual([['query: first', 'query: second']]);
  });

  it('refuses to load a known model with a mismatched configured dimension', async () => {
    const { embedder } = await loadEmbedder('Xenova/bge-small-en-v1.5', 768);
    await expect(embedder.embedTexts(['text'])).rejects.toThrow(/384 dimensions but EMBEDDING_DIMENSIONS is 768/);
    expect(fake.loads).toEqual([]);
  });

  it('rejects vectors whose length differs from the configured dimensions', async () => {
    fake.dimensions = 256;
    const { embedder } = await loadEmbedder('someone/custom-model', 384);
    await expect(embedder.embedTexts(['text'])).rejects.toThrow(/returned 256 dimensions but EMBEDDING_DIMENSIONS is 384/);
  });

  it('surfaces a load failure and retries loading on the next call', async () => {
    fake.failLoad = true;
    const { embedder } = await loadEmbedder('Xenova/all-MiniLM-L6-v2');
    await expect(embedder.embedTexts(['text'])).rejects.toThrow('could not download model');
    fake.failLoad = false;
    await expect(embedder.embedTexts(['text'])).resolves.toHaveLength(1);
    expect(fake.loads).toHaveLength(2);
  });

  it('surfaces an inference failure as a retrieval embedding failure', async () => {
    fake.failInference = true;
    await loadEmbedder('Xenova/all-MiniLM-L6-v2');
    const { embedQuery, VectorRetrievalError } = await import('../../src/intelligence/vector-retriever.js');
    const failure = await embedQuery('query').catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(VectorRetrievalError);
    expect(failure).toMatchObject({ reason: 'EMBEDDING_FAILED' });
  });
});
