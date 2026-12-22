import { describe, expect, it } from 'vitest';
import { selectEvidence, textSimilarity } from '../../src/intelligence/evidence-selector.js';

function evidence(chunkId: string, overrides: Partial<{ policyVersionId: string; clauseIdentifier: string | null; content: string; pageStart: number }> = {}) {
  return {
    chunkId,
    policyVersionId: 'version-1',
    clauseIdentifier: `SEC-${chunkId}`,
    content: `Clause ${chunkId} describes a distinct rule about topic ${chunkId} with its own wording.`,
    pageStart: 1,
    ...overrides,
  };
}

const options = { maxItems: 6, tokenBudget: 1500, nearDuplicateSimilarity: 0.85 };

describe('selectEvidence', () => {
  it('keeps independent clauses in order with evidence ids and metadata', () => {
    const result = selectEvidence([evidence('1'), evidence('2', { pageStart: 2 }), evidence('3')], options);

    expect(result.selected.map((item) => [item.evidenceId, item.chunkId])).toEqual([
      ['E1', '1'],
      ['E2', '2'],
      ['E3', '3'],
    ]);
    expect(result.selected[1]).toMatchObject({ clauseIdentifier: 'SEC-2', policyVersionId: 'version-1', pageStart: 2 });
    expect(result.skipped).toEqual([]);
  });

  it('drops a second chunk of the same clause in the same version', () => {
    const result = selectEvidence([evidence('1'), evidence('2', { clauseIdentifier: 'SEC-1' })], options);
    expect(result.selected.map((item) => item.chunkId)).toEqual(['1']);
    expect(result.skipped).toEqual([{ chunkId: '2', reason: 'DUPLICATE_CLAUSE' }]);
  });

  it('keeps the same clause identifier from different policies or versions', () => {
    const result = selectEvidence([evidence('1'), evidence('2', { clauseIdentifier: 'SEC-1', policyVersionId: 'version-2' })], options);
    expect(result.selected).toHaveLength(2);
  });

  it('drops near-duplicate text even when the clause identifier differs', () => {
    const text = 'Employees must never share their passwords or login credentials with anyone, including colleagues.';
    const result = selectEvidence(
      [evidence('1', { content: text }), evidence('2', { content: `${text} ` }), evidence('3', { content: 'Laptops must be locked.' })],
      options,
    );
    expect(result.selected.map((item) => item.chunkId)).toEqual(['1', '3']);
    expect(result.skipped).toEqual([{ chunkId: '2', reason: 'NEAR_DUPLICATE' }]);
  });

  it('keeps chunks without clause identifiers unless their text repeats', () => {
    const result = selectEvidence([evidence('1', { clauseIdentifier: null }), evidence('2', { clauseIdentifier: null })], options);
    expect(result.selected).toHaveLength(2);
  });

  it('respects the token budget and skips evidence that does not fit', () => {
    const long = evidence('1', { content: 'word '.repeat(200) });
    const result = selectEvidence([long, evidence('2', { content: 'more '.repeat(200) }), evidence('3')], { ...options, tokenBudget: 300 });

    expect(result.selected.map((item) => item.chunkId)).toEqual(['1', '3']);
    expect(result.skipped).toEqual([{ chunkId: '2', reason: 'TOKEN_BUDGET' }]);
    expect(result.totalTokens).toBe(result.selected.reduce((total, item) => total + item.tokenCount, 0));
    expect(result.totalTokens).toBeLessThanOrEqual(300);
  });

  it('limits the number of selected items', () => {
    const result = selectEvidence(['1', '2', '3', '4'].map((id) => evidence(id)), { ...options, maxItems: 2 });
    expect(result.selected).toHaveLength(2);
    expect(result.skipped.map((item) => item.reason)).toEqual(['MAX_ITEMS', 'MAX_ITEMS']);
  });

  it('returns nothing for no candidates and never invents content', () => {
    expect(selectEvidence([], options)).toEqual({ selected: [], skipped: [], totalTokens: 0 });
    const input = [evidence('1')];
    expect(selectEvidence(input, options).selected[0]?.content).toBe(input[0]?.content);
  });
});

describe('textSimilarity', () => {
  it('measures word overlap', () => {
    expect(textSimilarity('a b c d', 'a b c d')).toBe(1);
    expect(textSimilarity('alpha beta', 'gamma delta')).toBe(0);
    expect(textSimilarity('alpha beta gamma', 'alpha beta delta')).toBeCloseTo(0.5, 5);
  });
});
