import { describe, expect, it } from 'vitest';
import { aggregateBm25Lists, aggregateVectorLists } from '../../src/intelligence/multi-query-fusion.js';
import { fuseWithRrf } from '../../src/intelligence/rrf.js';

describe('multi-query aggregation', () => {
  it('keeps each chunk once per family at its best rank across variants', () => {
    const merged = aggregateBm25Lists([
      [
        { chunkId: 'a', rank: 1, score: -5 },
        { chunkId: 'b', rank: 2, score: -4 },
      ],
      [
        { chunkId: 'b', rank: 1, score: -9 },
        { chunkId: 'c', rank: 2, score: -3 },
      ],
    ]);
    expect(merged).toEqual([
      { chunkId: 'a', rank: 1, score: -5 },
      { chunkId: 'b', rank: 2, score: -9 },
      { chunkId: 'c', rank: 3, score: -3 },
    ]);
  });

  it('orders vector candidates by their smallest distance across variants', () => {
    const merged = aggregateVectorLists([
      [
        { chunkId: 'a', rank: 1, distance: 0.6 },
        { chunkId: 'b', rank: 2, distance: 0.7 },
      ],
      [{ chunkId: 'b', rank: 1, distance: 0.4 }],
    ]);
    expect(merged).toEqual([
      { chunkId: 'b', rank: 1, distance: 0.4 },
      { chunkId: 'a', rank: 2, distance: 0.6 },
    ]);
  });

  it('does not reward a chunk for appearing in many variant lists', () => {
    const repeated = Array.from({ length: 3 }, () => [{ chunkId: 'popular', rank: 1, score: -2 }]);
    const once = [[{ chunkId: 'popular', rank: 1, score: -2 }]];
    const vector = [{ chunkId: 'popular', rank: 1, distance: 0.3 }];
    const fusedRepeated = fuseWithRrf(aggregateBm25Lists(repeated), vector, 10);
    const fusedOnce = fuseWithRrf(aggregateBm25Lists(once), vector, 10);
    expect(fusedRepeated).toEqual(fusedOnce);
  });

  it('breaks ties deterministically by variant order then chunk id', () => {
    const merged = aggregateBm25Lists([[{ chunkId: 'z', rank: 1, score: -1 }], [{ chunkId: 'a', rank: 1, score: -1 }]]);
    expect(merged.map((match) => match.chunkId)).toEqual(['z', 'a']);
  });

  it('handles empty inputs', () => {
    expect(aggregateBm25Lists([])).toEqual([]);
    expect(aggregateVectorLists([[], []])).toEqual([]);
  });
});
