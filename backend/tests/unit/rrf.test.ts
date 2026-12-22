import { describe, expect, it } from 'vitest';
import { fuseWithRrf, reciprocalRank } from '../../src/intelligence/rrf.js';

const bm25 = (chunkId: string, rank: number) => ({ chunkId, rank, score: -10 + rank, stableKey: `key-${chunkId}` });
const vector = (chunkId: string, rank: number) => ({ chunkId, rank, distance: 0.1 * rank, stableKey: `key-${chunkId}` });

describe('fuseWithRrf', () => {
  it('uses the standard 1 / (k + rank) formula with k = 60 by default', () => {
    const [only] = fuseWithRrf([bm25('a', 1)], [], 10);
    expect(only?.rrfScore).toBeCloseTo(1 / 61, 12);
    expect(reciprocalRank(3, 10)).toBeCloseTo(1 / 13, 12);
  });

  it('adds the contributions of a chunk found by both methods and keeps both source scores', () => {
    const [top] = fuseWithRrf([bm25('a', 2)], [vector('a', 3)], 10);
    expect(top).toEqual({
      chunkId: 'a',
      stableKey: 'key-a',
      rrfScore: 1 / 62 + 1 / 63,
      bm25Rank: 2,
      bm25Score: -8,
      vectorRank: 3,
      vectorDistance: expect.closeTo(0.3, 10),
    });
  });

  it('ranks chunks found by both methods above chunks found by one method at similar ranks', () => {
    const fused = fuseWithRrf([bm25('keyword-only', 1), bm25('both', 2)], [vector('vector-only', 1), vector('both', 2)], 10);
    expect(fused.map((match) => match.chunkId)).toEqual(['both', 'keyword-only', 'vector-only']);
  });

  it('keeps single-source chunks with null values for the missing method', () => {
    const fused = fuseWithRrf([bm25('a', 1)], [vector('b', 1)], 10);
    expect(fused.find((match) => match.chunkId === 'a')).toMatchObject({ vectorRank: null, vectorDistance: null, bm25Rank: 1 });
    expect(fused.find((match) => match.chunkId === 'b')).toMatchObject({ bm25Rank: null, bm25Score: null, vectorRank: 1 });
  });

  it('merges duplicates within a list by keeping the first occurrence', () => {
    const fused = fuseWithRrf([bm25('a', 1), bm25('a', 4)], [], 10);
    expect(fused).toHaveLength(1);
    expect(fused[0]).toMatchObject({ bm25Rank: 1, rrfScore: 1 / 61 });
  });

  it('honours a custom k and the result limit', () => {
    const fused = fuseWithRrf([bm25('a', 1), bm25('b', 2), bm25('c', 3)], [], 2, 1);
    expect(fused.map((match) => match.chunkId)).toEqual(['a', 'b']);
    expect(fused[0]?.rrfScore).toBeCloseTo(1 / 2, 12);
  });

  it('breaks score ties deterministically by best rank and then chunk id', () => {
    const first = fuseWithRrf([bm25('z', 1), bm25('y', 2)], [vector('y', 1), vector('z', 2)], 10);
    const second = fuseWithRrf([bm25('z', 1), bm25('y', 2)], [vector('y', 1), vector('z', 2)], 10);
    expect(first.map((match) => match.chunkId)).toEqual(['y', 'z']);
    expect(second).toEqual(first);
  });

  it('breaks ties by stable key so random chunk ids and input order do not change the ranking', () => {
    const keyed = (chunkId: string, stableKey: string, rank: number) => ({ chunkId, rank, score: -1, stableKey });
    const forward = fuseWithRrf([keyed('9f3c', 'Policy A|1|2', 1)], [{ chunkId: '01ab', rank: 1, distance: 0.4, stableKey: 'Policy A|1|1' }], 10);
    const renamed = fuseWithRrf([keyed('00aa', 'Policy A|1|2', 1)], [{ chunkId: 'ffee', rank: 1, distance: 0.4, stableKey: 'Policy A|1|1' }], 10);
    expect(forward.map((match) => match.stableKey)).toEqual(['Policy A|1|1', 'Policy A|1|2']);
    expect(renamed.map((match) => match.stableKey)).toEqual(['Policy A|1|1', 'Policy A|1|2']);
  });

  it('returns nothing when both lists are empty', () => {
    expect(fuseWithRrf([], [], 10)).toEqual([]);
  });
});
