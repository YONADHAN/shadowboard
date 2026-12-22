import { z } from 'zod';
import { RETRIEVAL } from '../config/constants.js';
import { normalizeQuery } from '../intelligence/query-validator.js';

export const retrievalSearchSchema = z.strictObject({
  query: z
    .string({ error: 'Query must be text' })
    .max(RETRIEVAL.QUERY_MAX_LENGTH * 2, `Query must be at most ${RETRIEVAL.QUERY_MAX_LENGTH} characters`)
    .transform(normalizeQuery)
    .pipe(
      z
        .string()
        .min(1, 'Query must not be empty')
        .min(RETRIEVAL.QUERY_MIN_LENGTH, `Query must be at least ${RETRIEVAL.QUERY_MIN_LENGTH} characters`)
        .max(RETRIEVAL.QUERY_MAX_LENGTH, `Query must be at most ${RETRIEVAL.QUERY_MAX_LENGTH} characters`)
        .regex(/[\p{L}\p{N}]/u, 'Query must contain at least one word or number'),
    ),
  limit: z
    .number({ error: 'Limit must be a number' })
    .int('Limit must be a whole number')
    .min(1, 'Limit must be at least 1')
    .max(RETRIEVAL.MAX_LIMIT, `Limit must be at most ${RETRIEVAL.MAX_LIMIT}`)
    .default(RETRIEVAL.DEFAULT_LIMIT),
});

export type RetrievalSearchInput = z.infer<typeof retrievalSearchSchema>;
