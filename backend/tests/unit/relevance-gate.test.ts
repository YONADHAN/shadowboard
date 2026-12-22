import { describe, expect, it } from 'vitest';
import { evaluateRelevance, evaluateRelevanceAcrossVariants, type GateCandidate } from '../../src/intelligence/relevance-gate.js';

const thresholds = { strongDistance: 0.55, supportedDistance: 0.65, minKeywordCoverage: 0.5 };

function candidate(overrides: Partial<GateCandidate> = {}): GateCandidate {
  return {
    chunkId: 'chunk-1',
    content: 'Employees must never share their passwords with anyone.',
    sectionTitle: '2. Passwords and Authentication',
    bm25Rank: 1,
    vectorDistance: 0.3,
    ...overrides,
  };
}

const passwordTerms = ['employees', 'share', 'passwords'];

describe('evaluateRelevance', () => {
  it('finds evidence for a strong semantic match', () => {
    const result = evaluateRelevance(passwordTerms, [candidate()], thresholds);
    expect(result).toMatchObject({ decision: 'EVIDENCE_FOUND', reason: 'STRONG_SEMANTIC_MATCH', supportedChunkIds: ['chunk-1'] });
  });

  it('abstains when there are no results', () => {
    const result = evaluateRelevance(passwordTerms, [], thresholds);
    expect(result).toMatchObject({ decision: 'INSUFFICIENT_EVIDENCE', reason: 'NO_RESULTS', supportedChunkIds: [], bestVectorDistance: null });
  });

  it('abstains when both semantic and keyword evidence are weak', () => {
    const result = evaluateRelevance(
      ['cafeteria', 'menu', 'friday'],
      [candidate({ vectorDistance: 0.86, bm25Rank: null }), candidate({ chunkId: 'chunk-2', vectorDistance: 0.9, bm25Rank: 3 })],
      thresholds,
    );
    expect(result).toMatchObject({ decision: 'INSUFFICIENT_EVIDENCE', reason: 'WEAK_EVIDENCE', bestVectorDistance: 0.86 });
  });

  it('treats the strong distance threshold as inclusive', () => {
    expect(evaluateRelevance(['unrelated'], [candidate({ vectorDistance: 0.55 })], thresholds).decision).toBe('EVIDENCE_FOUND');
    expect(evaluateRelevance(['unrelated'], [candidate({ vectorDistance: 0.5501 })], thresholds).decision).toBe('INSUFFICIENT_EVIDENCE');
  });

  it('accepts a moderate semantic match only when keyword evidence agrees', () => {
    const moderate = candidate({ vectorDistance: 0.6 });
    expect(evaluateRelevance(passwordTerms, [moderate], thresholds)).toMatchObject({
      decision: 'EVIDENCE_FOUND',
      reason: 'SEMANTIC_AND_KEYWORD_MATCH',
    });
    expect(evaluateRelevance(['holiday', 'calendar'], [moderate], thresholds).decision).toBe('INSUFFICIENT_EVIDENCE');
  });

  it('treats the supported distance and keyword coverage thresholds as inclusive boundaries', () => {
    const atBoundary = candidate({ vectorDistance: 0.65, content: 'Employees must share nothing.', sectionTitle: null });
    expect(evaluateRelevance(['employees', 'holiday'], [atBoundary], thresholds).decision).toBe('EVIDENCE_FOUND');
    expect(evaluateRelevance(['employees', 'holiday', 'calendar'], [atBoundary], thresholds).decision).toBe('INSUFFICIENT_EVIDENCE');
    expect(evaluateRelevance(['employees', 'holiday'], [candidate({ ...atBoundary, vectorDistance: 0.651 })], thresholds).decision).toBe(
      'INSUFFICIENT_EVIDENCE',
    );
  });

  it('does not accept keyword evidence alone', () => {
    const keywordOnly = candidate({ vectorDistance: null, bm25Rank: 1 });
    const result = evaluateRelevance(passwordTerms, [keywordOnly], thresholds);
    expect(result.decision).toBe('INSUFFICIENT_EVIDENCE');
    expect(result.assessments[0]).toMatchObject({ keywordSupport: true, semanticSupport: false, keywordCoverage: 1 });
  });

  it('does not count keyword coverage for chunks that keyword search did not retrieve', () => {
    const result = evaluateRelevance(passwordTerms, [candidate({ vectorDistance: 0.6, bm25Rank: null })], thresholds);
    expect(result.decision).toBe('INSUFFICIENT_EVIDENCE');
  });

  it('accepts evidence found only by vector search when it is semantically strong', () => {
    const result = evaluateRelevance(['reimbursement'], [candidate({ bm25Rank: null, vectorDistance: 0.4 })], thresholds);
    expect(result.decision).toBe('EVIDENCE_FOUND');
  });

  it('returns only the supported chunks in their original order', () => {
    const result = evaluateRelevance(
      passwordTerms,
      [
        candidate({ chunkId: 'weak', vectorDistance: 0.8 }),
        candidate({ chunkId: 'strong', vectorDistance: 0.2 }),
        candidate({ chunkId: 'moderate', vectorDistance: 0.6 }),
      ],
      thresholds,
    );
    expect(result.supportedChunkIds).toEqual(['strong', 'moderate']);
    expect(result.bestVectorDistance).toBe(0.2);
    expect(result.bestKeywordCoverage).toBe(1);
  });
});

describe('evaluateRelevanceAcrossVariants', () => {
  const thresholds = { strongDistance: 0.55, supportedDistance: 0.65, minKeywordCoverage: 0.5 };
  const candidate = (chunkId: string, vectorDistance: number | null, bm25Rank: number | null, content = 'employees must never share passwords') => ({
    chunkId,
    content,
    sectionTitle: null,
    bm25Rank,
    vectorDistance,
  });

  it('supports a chunk when any single formulation passes the unchanged thresholds', () => {
    const result = evaluateRelevanceAcrossVariants(
      [
        { queryTerms: ['colleague', 'borrowed', 'login'], candidates: [candidate('a', 0.7, 1), candidate('b', 0.8, null)] },
        { queryTerms: ['password', 'share'], candidates: [candidate('a', 0.5, 1), candidate('b', 0.9, null)] },
      ],
      thresholds,
    );
    expect(result.decision).toBe('EVIDENCE_FOUND');
    expect(result.reason).toBe('STRONG_SEMANTIC_MATCH');
    expect(result.supportedChunkIds).toEqual(['a']);
    expect(result.supportingVariantIndexes).toEqual([1]);
    expect(result.rejectedCount).toBe(1);
  });

  it('abstains when no formulation passes', () => {
    const result = evaluateRelevanceAcrossVariants(
      [
        { queryTerms: ['cafeteria', 'menu'], candidates: [candidate('a', 0.86, null)] },
        { queryTerms: ['menu'], candidates: [candidate('a', 0.8, 2, 'unrelated text')] },
      ],
      thresholds,
    );
    expect(result.decision).toBe('INSUFFICIENT_EVIDENCE');
    expect(result.supportedChunkIds).toEqual([]);
    expect(result.bestVectorDistance).toBe(0.8);
  });

  it('applies the configured thresholds exactly at their boundaries', () => {
    const at = (distance: number, bm25Rank: number | null, content: string) =>
      evaluateRelevanceAcrossVariants([{ queryTerms: ['share', 'passwords'], candidates: [candidate('a', distance, bm25Rank, content)] }], thresholds).decision;
    expect(at(0.55, null, 'unrelated')).toBe('EVIDENCE_FOUND');
    expect(at(0.5501, null, 'unrelated')).toBe('INSUFFICIENT_EVIDENCE');
    expect(at(0.65, 1, 'share only')).toBe('EVIDENCE_FOUND');
    expect(at(0.6501, 1, 'share passwords')).toBe('INSUFFICIENT_EVIDENCE');
    expect(at(0.6, 1, 'nothing relevant')).toBe('INSUFFICIENT_EVIDENCE');
    expect(at(0.6, null, 'share passwords')).toBe('INSUFFICIENT_EVIDENCE');
  });

  it('returns no results when there are no variants or candidates', () => {
    expect(evaluateRelevanceAcrossVariants([], thresholds).reason).toBe('NO_RESULTS');
    expect(evaluateRelevanceAcrossVariants([{ queryTerms: ['x'], candidates: [] }], thresholds).decision).toBe('INSUFFICIENT_EVIDENCE');
  });
});
