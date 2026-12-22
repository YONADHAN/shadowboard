import { z } from 'zod';
import { ANALYSIS, ANALYSIS_STATUSES } from '../config/constants.js';

const blankToUndefined = (value: unknown) => (typeof value === 'string' && value.trim() === '' ? undefined : value);

export const createAnalysisSchema = z.strictObject({
  query: z
    .string({ error: 'Describe the incident or question as text' })
    .transform((value) => value.replace(/\s+/g, ' ').trim())
    .pipe(
      z
        .string()
        .min(ANALYSIS.QUERY_MIN_LENGTH, `Description must be at least ${ANALYSIS.QUERY_MIN_LENGTH} characters`)
        .max(ANALYSIS.QUERY_MAX_LENGTH, `Description must be at most ${ANALYSIS.QUERY_MAX_LENGTH} characters`)
        .regex(/[\p{L}\p{N}]/u, 'Description must contain letters or numbers'),
    ),
});

export const analysisIdParamsSchema = z.object({
  id: z.string().trim().min(1).max(100),
});

export const listAnalysesQuerySchema = z.object({
  page: z.preprocess(blankToUndefined, z.coerce.number().int().min(1, 'Page must be at least 1').default(1)),
  limit: z.preprocess(
    blankToUndefined,
    z.coerce
      .number()
      .int()
      .min(1, 'Limit must be at least 1')
      .max(ANALYSIS.MAX_PAGE_SIZE, `Limit must be at most ${ANALYSIS.MAX_PAGE_SIZE}`)
      .default(ANALYSIS.DEFAULT_PAGE_SIZE),
  ),
  status: z.preprocess(blankToUndefined, z.enum(ANALYSIS_STATUSES).optional()),
});

export type CreateAnalysisInput = z.infer<typeof createAnalysisSchema>;
export type AnalysisIdParams = z.infer<typeof analysisIdParamsSchema>;
export type ListAnalysesQuery = z.infer<typeof listAnalysesQuerySchema>;
