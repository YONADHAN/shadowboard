import { RETRIEVAL } from '../config/constants.js';
import { tokenize } from './query-terms.js';

export type QueryRejection = 'NOT_TEXT' | 'EMPTY' | 'TOO_SHORT' | 'TOO_LONG' | 'NO_SEARCHABLE_TERMS';

export type QueryValidation = { valid: true; query: string } | { valid: false; reason: QueryRejection; message: string };

const REJECTION_MESSAGES: Record<QueryRejection, string> = {
  NOT_TEXT: 'Query must be text',
  EMPTY: 'Query must not be empty',
  TOO_SHORT: `Query must be at least ${RETRIEVAL.QUERY_MIN_LENGTH} characters`,
  TOO_LONG: `Query must be at most ${RETRIEVAL.QUERY_MAX_LENGTH} characters`,
  NO_SEARCHABLE_TERMS: 'Query must contain at least one word or number',
};

function reject(reason: QueryRejection): QueryValidation {
  return { valid: false, reason, message: REJECTION_MESSAGES[reason] };
}

export function normalizeQuery(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200d\u2060\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function validateQuery(raw: unknown): QueryValidation {
  if (typeof raw !== 'string') {
    return reject('NOT_TEXT');
  }
  if (raw.length > RETRIEVAL.QUERY_MAX_LENGTH * 2) {
    return reject('TOO_LONG');
  }
  const query = normalizeQuery(raw);
  if (query.length === 0) {
    return reject('EMPTY');
  }
  if (query.length < RETRIEVAL.QUERY_MIN_LENGTH) {
    return reject('TOO_SHORT');
  }
  if (query.length > RETRIEVAL.QUERY_MAX_LENGTH) {
    return reject('TOO_LONG');
  }
  if (tokenize(query).length === 0) {
    return reject('NO_SEARCHABLE_TERMS');
  }
  return { valid: true, query };
}

export function describeQueryForLogs(query: string): { queryLength: number; queryTermCount: number } {
  return { queryLength: query.length, queryTermCount: tokenize(query).length };
}
