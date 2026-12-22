import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

export interface RerankableText {
  chunkId: string;
  content: string;
  sectionTitle: string | null;
}

export type RerankStatus = 'RERANKED' | 'SKIPPED' | 'FALLBACK';

export interface RerankOutcome<T extends RerankableText> {
  items: Array<T & { rerankScore: number | null }>;
  status: RerankStatus;
  model: string | null;
  durationMs: number;
}

interface CrossEncoder {
  score(query: string, passages: string[]): Promise<number[]>;
}

let localCrossEncoderPromise: Promise<CrossEncoder> | null = null;

async function loadLocalCrossEncoder(): Promise<CrossEncoder> {
  const transformers = await import('@huggingface/transformers');
  transformers.env.cacheDir = env.EMBEDDING_CACHE_DIR;
  const startedAt = Date.now();
  const tokenizer = await transformers.AutoTokenizer.from_pretrained(env.RERANKER_MODEL);
  const model = await transformers.AutoModelForSequenceClassification.from_pretrained(env.RERANKER_MODEL, { dtype: 'q8' });
  logger.info({ model: env.RERANKER_MODEL, durationMs: Date.now() - startedAt }, 'Reranker model loaded');
  return {
    async score(query: string, passages: string[]): Promise<number[]> {
      const inputs = tokenizer(new Array<string>(passages.length).fill(query), { text_pair: passages, padding: true, truncation: true });
      const output = (await model(inputs)) as { logits: { tolist: () => number[][] } };
      return output.logits.tolist().map((row) => row[0] ?? Number.NEGATIVE_INFINITY);
    },
  };
}

export const crossEncoder = {
  async scorePairs(query: string, passages: string[]): Promise<number[]> {
    localCrossEncoderPromise ??= loadLocalCrossEncoder().catch((error: unknown) => {
      localCrossEncoderPromise = null;
      throw error;
    });
    const encoder = await localCrossEncoderPromise;
    return encoder.score(query, passages);
  },
};

export function rerankerModelName(): string | null {
  return env.RERANKER_PROVIDER === 'local' ? env.RERANKER_MODEL : null;
}

function passageText(candidate: RerankableText): string {
  return candidate.sectionTitle ? `${candidate.sectionTitle}\n${candidate.content}` : candidate.content;
}

function keepOriginalOrder<T extends RerankableText>(candidates: T[], topN: number): Array<T & { rerankScore: number | null }> {
  return candidates.slice(0, topN).map((candidate) => ({ ...candidate, rerankScore: null }));
}

function assertUsableScores(scores: number[], expected: number): void {
  if (scores.length !== expected || scores.some((score) => !Number.isFinite(score))) {
    throw new Error(`Reranker returned ${scores.length} usable scores for ${expected} candidates`);
  }
}

export async function rerankCandidates<T extends RerankableText>(query: string, candidates: T[], topN: number): Promise<RerankOutcome<T>> {
  const startedAt = performance.now();
  const elapsed = () => Math.round((performance.now() - startedAt) * 100) / 100;
  if (env.RERANKER_PROVIDER === 'none' || candidates.length === 0) {
    return { items: keepOriginalOrder(candidates, topN), status: 'SKIPPED', model: null, durationMs: elapsed() };
  }
  try {
    const scores = await crossEncoder.scorePairs(query, candidates.map(passageText));
    assertUsableScores(scores, candidates.length);
    const items = candidates
      .map((candidate, index) => ({ candidate, score: scores[index] ?? Number.NEGATIVE_INFINITY, index }))
      .sort((left, right) => right.score - left.score || left.index - right.index)
      .slice(0, topN)
      .map(({ candidate, score }) => ({ ...candidate, rerankScore: score }));
    return { items, status: 'RERANKED', model: env.RERANKER_MODEL, durationMs: elapsed() };
  } catch (error) {
    logger.warn({ err: error, candidateCount: candidates.length }, 'Reranking failed; keeping retrieval order');
    return { items: keepOriginalOrder(candidates, topN), status: 'FALLBACK', model: env.RERANKER_MODEL, durationMs: elapsed() };
  }
}
