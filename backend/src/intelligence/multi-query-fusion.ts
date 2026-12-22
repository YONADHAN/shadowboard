import type { Bm25Match } from './bm25-retriever.js';
import type { VectorMatch } from './vector-retriever.js';

interface Ranked {
  variantIndex: number;
}

function compareIds(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export function aggregateBm25Lists(lists: Bm25Match[][]): Bm25Match[] {
  const best = new Map<string, Bm25Match & Ranked>();
  lists.forEach((list, variantIndex) => {
    for (const match of list) {
      const current = best.get(match.chunkId);
      if (!current || match.rank < current.rank) {
        best.set(match.chunkId, { ...match, variantIndex });
      }
    }
  });
  return [...best.values()]
    .sort((left, right) => left.rank - right.rank || left.variantIndex - right.variantIndex || compareIds(left.chunkId, right.chunkId))
    .map((match, index) => ({ chunkId: match.chunkId, rank: index + 1, score: match.score }));
}

export function aggregateVectorLists(lists: VectorMatch[][]): VectorMatch[] {
  const best = new Map<string, VectorMatch & Ranked>();
  lists.forEach((list, variantIndex) => {
    for (const match of list) {
      const current = best.get(match.chunkId);
      if (!current || match.distance < current.distance) {
        best.set(match.chunkId, { ...match, variantIndex });
      }
    }
  });
  return [...best.values()]
    .sort((left, right) => left.distance - right.distance || left.variantIndex - right.variantIndex || compareIds(left.chunkId, right.chunkId))
    .map((match, index) => ({ chunkId: match.chunkId, rank: index + 1, distance: match.distance }));
}
