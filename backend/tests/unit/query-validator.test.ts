import { describe, expect, it } from 'vitest';
import { extractQueryTerms, keywordCoverage, stemTerm } from '../../src/intelligence/query-terms.js';
import { describeQueryForLogs, normalizeQuery, validateQuery } from '../../src/intelligence/query-validator.js';

describe('validateQuery', () => {
  it('normalizes whitespace and control characters without changing words', () => {
    expect(validateQuery('  An employee\tshared\n\n their   PASSWORD.\u0000 ')).toEqual({
      valid: true,
      query: 'An employee shared their PASSWORD.',
    });
  });

  it.each([
    [42, 'NOT_TEXT'],
    [null, 'NOT_TEXT'],
    ['   \n\t ', 'EMPTY'],
    ['ab', 'TOO_SHORT'],
    ['a'.repeat(2001), 'TOO_LONG'],
    ['?!?!', 'NO_SEARCHABLE_TERMS'],
  ])('rejects %j with %s', (input, reason) => {
    expect(validateQuery(input)).toMatchObject({ valid: false, reason });
  });

  it('accepts a query at the maximum length after whitespace is collapsed', () => {
    expect(validateQuery(`${'a'.repeat(2000)}     `)).toMatchObject({ valid: true });
  });

  it('describes queries for logs without their content', () => {
    expect(describeQueryForLogs('Employee shared a password')).toEqual({ queryLength: 26, queryTermCount: 4 });
    expect(normalizeQuery('a\u200bb')).toBe('a b');
  });
});

describe('query terms', () => {
  it('removes stopwords and duplicates', () => {
    expect(extractQueryTerms('Can an employee approve their own expense claim? Expense!')).toEqual(['employee', 'approve', 'expense', 'claim']);
  });

  it('keeps numbers and falls back to all words when only stopwords remain', () => {
    expect(extractQueryTerms('Who approves purchases above INR 100,000?')).toEqual(['approves', 'purchases', 'inr', '100', '000']);
    expect(extractQueryTerms('what is it')).toEqual(['what', 'is', 'it']);
  });

  it('measures keyword coverage with light stemming', () => {
    expect(stemTerm('passwords')).toBe('password');
    expect(stemTerm('bus')).toBe('bus');
    expect(stemTerm('shared')).toBe(stemTerm('share'));
    expect(stemTerm('approves')).toBe(stemTerm('approve'));
    expect(keywordCoverage(['shared', 'passwords', 'holiday'], 'Never share your password.')).toBeCloseTo(2 / 3, 5);
    expect(keywordCoverage([], 'anything')).toBe(0);
  });
});
