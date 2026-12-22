import { RETRIEVAL } from '../config/constants.js';
import type { Bm25Match } from './bm25-retriever.js';
import { compareStable } from './stable-order.js';
import type { VectorMatch } from './vector-retriever.js';

export interface FusedMatch {
  chunkId: string;
  stableKey: string;
  rrfScore: number;
  bm25Rank: number | null;
  bm25Score: number | null;
  vectorRank: number | null;
  vectorDistance: number | null;
}

export function reciprocalRank(rank: number, k: number): number {
  return 1 / (k + rank);
}

function bestRank(match: FusedMatch): number {
  return Math.min(match.bm25Rank ?? Infinity, match.vectorRank ?? Infinity);
}

function compareFused(left: FusedMatch, right: FusedMatch): number {
  if (right.rrfScore !== left.rrfScore) {
    return right.rrfScore - left.rrfScore;
  }
  if (bestRank(left) !== bestRank(right)) {
    return bestRank(left) - bestRank(right);
  }
  return compareStable(left, right);
}

export function fuseWithRrf(bm25: Bm25Match[], vector: VectorMatch[], limit: number, k: number = RETRIEVAL.RRF_K): FusedMatch[] {
  const fused = new Map<string, FusedMatch>();
  const entryFor = (chunkId: string, stableKey: string): FusedMatch => {
    const existing = fused.get(chunkId);
    if (existing) {
      return existing;
    }
    const created: FusedMatch = { chunkId, stableKey, rrfScore: 0, bm25Rank: null, bm25Score: null, vectorRank: null, vectorDistance: null };
    fused.set(chunkId, created);
    return created;
  };

  for (const match of bm25) {
    const entry = entryFor(match.chunkId, match.stableKey);
    if (entry.bm25Rank === null) {
      entry.bm25Rank = match.rank;
      entry.bm25Score = match.score;
      entry.rrfScore += reciprocalRank(match.rank, k);
    }
  }
  for (const match of vector) {
    const entry = entryFor(match.chunkId, match.stableKey);
    if (entry.vectorRank === null) {
      entry.vectorRank = match.rank;
      entry.vectorDistance = match.distance;
      entry.rrfScore += reciprocalRank(match.rank, k);
    }
  }

  return [...fused.values()].sort(compareFused).slice(0, limit);
}
