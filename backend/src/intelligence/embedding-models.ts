export type EmbeddingRole = 'query' | 'passage';
export type EmbeddingPooling = 'mean' | 'cls';

export interface EmbeddingModelProfile {
  id: string;
  dimensions: number | null;
  pooling: EmbeddingPooling;
  normalize: boolean;
  queryPrefix: string;
  passagePrefix: string;
  license: string | null;
}

export const EMBEDDING_MODEL_PROFILES: readonly EmbeddingModelProfile[] = [
  {
    id: 'Xenova/all-MiniLM-L6-v2',
    dimensions: 384,
    pooling: 'mean',
    normalize: true,
    queryPrefix: '',
    passagePrefix: '',
    license: 'Apache-2.0',
  },
  {
    id: 'Xenova/bge-small-en-v1.5',
    dimensions: 384,
    pooling: 'cls',
    normalize: true,
    queryPrefix: 'Represent this sentence for searching relevant passages: ',
    passagePrefix: '',
    license: 'MIT',
  },
  {
    id: 'Xenova/e5-small-v2',
    dimensions: 384,
    pooling: 'mean',
    normalize: true,
    queryPrefix: 'query: ',
    passagePrefix: 'passage: ',
    license: 'MIT',
  },
];

export function getEmbeddingProfile(modelId: string): EmbeddingModelProfile {
  const known = EMBEDDING_MODEL_PROFILES.find((profile) => profile.id === modelId);
  return (
    known ?? {
      id: modelId,
      dimensions: null,
      pooling: 'mean',
      normalize: true,
      queryPrefix: '',
      passagePrefix: '',
      license: null,
    }
  );
}

export function prepareEmbeddingInputs(profile: EmbeddingModelProfile, texts: string[], role: EmbeddingRole): string[] {
  const prefix = role === 'query' ? profile.queryPrefix : profile.passagePrefix;
  return prefix === '' ? texts : texts.map((text) => `${prefix}${text}`);
}

export function assertProfileDimensions(profile: EmbeddingModelProfile, configuredDimensions: number): void {
  if (profile.dimensions !== null && profile.dimensions !== configuredDimensions) {
    throw new Error(
      `Embedding model ${profile.id} produces ${profile.dimensions} dimensions but EMBEDDING_DIMENSIONS is ${configuredDimensions}`,
    );
  }
}
