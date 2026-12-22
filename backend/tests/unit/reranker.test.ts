import { afterEach, describe, expect, it, vi } from 'vitest';
import { env } from '../../src/config/env.js';
import { crossEncoder, rerankCandidates } from '../../src/intelligence/reranker.js';

const candidates = [
  { chunkId: 'a', content: 'Laptops must be locked.', sectionTitle: '3. Acceptable Use', policyTitle: 'Security', rrfScore: 0.03 },
  { chunkId: 'b', content: 'Never share passwords.', sectionTitle: '2. Passwords', policyTitle: 'Security', rrfScore: 0.02 },
  { chunkId: 'c', content: 'Report incidents in one hour.', sectionTitle: null, policyTitle: 'Security', rrfScore: 0.01 },
];

function useProvider(provider: 'local' | 'none') {
  vi.spyOn(env, 'RERANKER_PROVIDER', 'get').mockReturnValue(provider);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('rerankCandidates', () => {
  it('orders candidates by cross-encoder score and keeps all source metadata', async () => {
    useProvider('local');
    const score = vi.spyOn(crossEncoder, 'scorePairs').mockResolvedValue([-9, 4.5, 1.2]);

    const outcome = await rerankCandidates('Can I share my password?', candidates, 3);

    expect(outcome.status).toBe('RERANKED');
    expect(outcome.items.map((item) => item.chunkId)).toEqual(['b', 'c', 'a']);
    expect(outcome.items[0]).toEqual({ ...candidates[1], rerankScore: 4.5 });
    expect(score).toHaveBeenCalledWith('Can I share my password?', [
      '3. Acceptable Use\nLaptops must be locked.',
      '2. Passwords\nNever share passwords.',
      'Report incidents in one hour.',
    ]);
  });

  it('returns only the configured number of top candidates', async () => {
    useProvider('local');
    vi.spyOn(crossEncoder, 'scorePairs').mockResolvedValue([1, 3, 2]);
    const outcome = await rerankCandidates('query', candidates, 2);
    expect(outcome.items.map((item) => item.chunkId)).toEqual(['b', 'c']);
  });

  it('keeps the original order for equal scores', async () => {
    useProvider('local');
    vi.spyOn(crossEncoder, 'scorePairs').mockResolvedValue([2, 2, 2]);
    const outcome = await rerankCandidates('query', candidates, 3);
    expect(outcome.items.map((item) => item.chunkId)).toEqual(['a', 'b', 'c']);
  });

  it('falls back to the retrieval order when the model fails', async () => {
    useProvider('local');
    vi.spyOn(crossEncoder, 'scorePairs').mockRejectedValue(new Error('model missing'));

    const outcome = await rerankCandidates('query', candidates, 2);

    expect(outcome.status).toBe('FALLBACK');
    expect(outcome.items).toEqual([
      { ...candidates[0], rerankScore: null },
      { ...candidates[1], rerankScore: null },
    ]);
  });

  it('falls back when the model returns unusable scores', async () => {
    useProvider('local');
    vi.spyOn(crossEncoder, 'scorePairs').mockResolvedValue([1, Number.NaN, 2]);
    expect((await rerankCandidates('query', candidates, 3)).status).toBe('FALLBACK');
    vi.spyOn(crossEncoder, 'scorePairs').mockResolvedValue([1]);
    expect((await rerankCandidates('query', candidates, 3)).status).toBe('FALLBACK');
  });

  it('skips reranking when it is disabled or there is nothing to rank', async () => {
    useProvider('none');
    const score = vi.spyOn(crossEncoder, 'scorePairs');
    const disabled = await rerankCandidates('query', candidates, 3);
    expect(disabled).toMatchObject({ status: 'SKIPPED', model: null });
    expect(disabled.items.map((item) => item.chunkId)).toEqual(['a', 'b', 'c']);

    useProvider('local');
    expect((await rerankCandidates('query', [], 3)).items).toEqual([]);
    expect(score).not.toHaveBeenCalled();
  });
});
