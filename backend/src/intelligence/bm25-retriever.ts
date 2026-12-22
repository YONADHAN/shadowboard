import { searchFtsIndex } from './fts-indexer.js';

export interface Bm25Match {
  chunkId: string;
  rank: number;
  score: number;
  stableKey: string;
}

export function retrieveBm25(query: string, limit: number): Bm25Match[] {
  return searchFtsIndex(query, limit).map((match, index) => ({
    chunkId: match.chunkId,
    rank: index + 1,
    score: match.score,
    stableKey: match.stableKey,
  }));
}
