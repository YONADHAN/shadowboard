import { describe, expect, it } from 'vitest';
import { aggregateBm25Lists, aggregateVectorLists } from '../../src/intelligence/multi-query-fusion.js';
import { fuseWithRrf } from '../../src/intelligence/rrf.js';

describe('multi-query aggregation', () => {
  it('keeps each chunk once per family at its best rank across variants', () => {
    const merged = aggregateBm25Lists([
      [
        { chunkId: 'a', rank: 1, score: -5, stableKey: 'k-a' },
        { chunkId: 'b', rank: 2, score: -4, stableKey: 'k-b' },
      ],
      [
        { chunkId: 'b', rank: 1, score: -9, stableKey: 'k-b' },
        { chunkId: 'c', rank: 2, score: -3, stableKey: 'k-c' },
      ],
    ]);
    expect(merged).toEqual([
      { chunkId: 'a', rank: 1, score: -5, stableKey: 'k-a' },
      { chunkId: 'b', rank: 2, score: -9, stableKey: 'k-b' },
      { chunkId: 'c', rank: 3, score: -3, stableKey: 'k-c' },
    ]);
  });

  it('orders vector candidates by their smallest distance across variants', () => {
    const merged = aggregateVectorLists([
      [
        { chunkId: 'a', rank: 1, distance: 0.6, stableKey: 'k-a' },
        { chunkId: 'b', rank: 2, distance: 0.7, stableKey: 'k-b' },
      ],
      [{ chunkId: 'b', rank: 1, distance: 0.4, stableKey: 'k-b' }],
    ]);
    expect(merged).toEqual([
      { chunkId: 'b', rank: 1, distance: 0.4, stableKey: 'k-b' },
      { chunkId: 'a', rank: 2, distance: 0.6, stableKey: 'k-a' },
    ]);
  });

  it('does not reward a chunk for appearing in many variant lists', () => {
    const repeated = Array.from({ length: 3 }, () => [{ chunkId: 'popular', rank: 1, score: -2, stableKey: 'k-popular' }]);
    const once = [[{ chunkId: 'popular', rank: 1, score: -2, stableKey: 'k-popular' }]];
    const vector = [{ chunkId: 'popular', rank: 1, distance: 0.3, stableKey: 'k-popular' }];
    const fusedRepeated = fuseWithRrf(aggregateBm25Lists(repeated), vector, 10);
    const fusedOnce = fuseWithRrf(aggregateBm25Lists(once), vector, 10);
    expect(fusedRepeated).toEqual(fusedOnce);
  });

  it('breaks ties deterministically by variant order then chunk id', () => {
    const merged = aggregateBm25Lists([[{ chunkId: 'z', rank: 1, score: -1, stableKey: 'k-z' }], [{ chunkId: 'a', rank: 1, score: -1, stableKey: 'k-a' }]]);
    expect(merged.map((match) => match.chunkId)).toEqual(['z', 'a']);
  });

  it('breaks equal-rank ties within a variant by stable key rather than random chunk id', () => {
    const forward = aggregateVectorLists([
      [
        { chunkId: 'ffff', rank: 1, distance: 0.5, stableKey: 'Policy A|1|0' },
        { chunkId: '0000', rank: 2, distance: 0.5, stableKey: 'Policy B|1|0' },
      ],
    ]);
    const reversed = aggregateVectorLists([
      [
        { chunkId: '0000', rank: 1, distance: 0.5, stableKey: 'Policy B|1|0' },
        { chunkId: 'ffff', rank: 2, distance: 0.5, stableKey: 'Policy A|1|0' },
      ],
    ]);
    expect(forward.map((match) => match.stableKey)).toEqual(['Policy A|1|0', 'Policy B|1|0']);
    expect(reversed).toEqual(forward);
  });

  it('handles empty inputs', () => {
    expect(aggregateBm25Lists([])).toEqual([]);
    expect(aggregateVectorLists([[], []])).toEqual([]);
  });
});
