import { z } from 'zod';
import { CHUNK_PAGE_SIZE, POLICY_CATEGORIES, POLICY_LIMITS, POLICY_STATUSES } from '../config/constants.js';

const blankToUndefined = (value: unknown) => (typeof value === 'string' && value.trim() === '' ? undefined : value);
const blankToNull = (value: unknown) => (typeof value === 'string' && value.trim() === '' ? null : value);

const categorySchema = z
  .string({ error: 'Category is required' })
  .trim()
  .toUpperCase()
  .pipe(z.enum(POLICY_CATEGORIES, { error: `Category must be one of: ${POLICY_CATEGORIES.join(', ')}` }));

const statusSchema = z
  .string()
  .trim()
  .toUpperCase()
  .pipe(z.enum(POLICY_STATUSES, { error: `Status must be one of: ${POLICY_STATUSES.join(', ')}` }));

export const createPolicySchema = z.strictObject({
  title: z
    .string({ error: 'Title is required' })
    .trim()
    .min(1, 'Title is required')
    .max(POLICY_LIMITS.TITLE_MAX_LENGTH, `Title must be at most ${POLICY_LIMITS.TITLE_MAX_LENGTH} characters`),
  description: z.preprocess(
    blankToNull,
    z
      .string()
      .trim()
      .max(POLICY_LIMITS.DESCRIPTION_MAX_LENGTH, `Description must be at most ${POLICY_LIMITS.DESCRIPTION_MAX_LENGTH} characters`)
      .nullable()
      .optional()
      .transform((value) => value ?? null),
  ),
  category: categorySchema,
});

export const updatePolicySchema = z
  .strictObject({
    title: createPolicySchema.shape.title.optional(),
    description: z.preprocess(
      blankToNull,
      z
        .string()
        .trim()
        .max(POLICY_LIMITS.DESCRIPTION_MAX_LENGTH, `Description must be at most ${POLICY_LIMITS.DESCRIPTION_MAX_LENGTH} characters`)
        .nullable()
        .optional(),
    ),
    category: categorySchema.optional(),
  })
  .refine(
    (value) => value.title !== undefined || value.description !== undefined || value.category !== undefined,
    'Provide at least one of title, description or category',
  );

export const listPoliciesQuerySchema = z.object({
  page: z.preprocess(blankToUndefined, z.coerce.number().int().min(1, 'Page must be at least 1').default(1)),
  limit: z.preprocess(
    blankToUndefined,
    z.coerce
      .number()
      .int()
      .min(1, 'Limit must be at least 1')
      .max(POLICY_LIMITS.PAGE_SIZE_MAX, `Limit must be at most ${POLICY_LIMITS.PAGE_SIZE_MAX}`)
      .default(POLICY_LIMITS.PAGE_SIZE_DEFAULT),
  ),
  search: z.preprocess(
    blankToUndefined,
    z.string().trim().max(POLICY_LIMITS.SEARCH_MAX_LENGTH, `Search must be at most ${POLICY_LIMITS.SEARCH_MAX_LENGTH} characters`).optional(),
  ),
  category: z.preprocess(blankToUndefined, categorySchema.optional()),
  status: z.preprocess(blankToUndefined, statusSchema.optional()),
});

export const policyIdParamsSchema = z.strictObject({
  id: z.uuid({ error: 'Policy id must be a valid UUID' }),
});

export const policyVersionParamsSchema = z.strictObject({
  id: z.uuid({ error: 'Policy id must be a valid UUID' }),
  versionId: z.uuid({ error: 'Version id must be a valid UUID' }),
});

export const listChunksQuerySchema = z.object({
  page: z.preprocess(blankToUndefined, z.coerce.number().int().min(1, 'Page must be at least 1').default(1)),
  limit: z.preprocess(
    blankToUndefined,
    z.coerce
      .number()
      .int()
      .min(1, 'Limit must be at least 1')
      .max(CHUNK_PAGE_SIZE.MAX, `Limit must be at most ${CHUNK_PAGE_SIZE.MAX}`)
      .default(CHUNK_PAGE_SIZE.DEFAULT),
  ),
});

const FILENAME_FORBIDDEN = /[\\/\u0000-\u001f\u007f]/;
const STORAGE_PATH_ALLOWED = /^[A-Za-z0-9._\-/]+$/;

export const createPolicyVersionSchema = z.strictObject({
  original_filename: z.preprocess(
    blankToNull,
    z
      .string()
      .trim()
      .max(POLICY_LIMITS.FILENAME_MAX_LENGTH, `Filename must be at most ${POLICY_LIMITS.FILENAME_MAX_LENGTH} characters`)
      .refine((value) => !FILENAME_FORBIDDEN.test(value), 'Filename must not contain path separators or control characters')
      .refine((value) => value !== '.' && value !== '..', 'Filename is invalid')
      .nullable()
      .optional()
      .transform((value) => value ?? null),
  ),
  storage_path: z.preprocess(
    blankToNull,
    z
      .string()
      .trim()
      .max(POLICY_LIMITS.STORAGE_PATH_MAX_LENGTH, `Storage path must be at most ${POLICY_LIMITS.STORAGE_PATH_MAX_LENGTH} characters`)
      .refine((value) => STORAGE_PATH_ALLOWED.test(value), 'Storage path contains unsupported characters')
      .refine((value) => !value.startsWith('/'), 'Storage path must be relative')
      .refine((value) => !value.split('/').some((segment) => segment === '..' || segment === '.'), 'Storage path must not traverse directories')
      .nullable()
      .optional()
      .transform((value) => value ?? null),
  ),
  file_hash: z.preprocess(
    blankToNull,
    z
      .string()
      .trim()
      .regex(/^[A-Fa-f0-9]{64}$/, 'File hash must be a SHA-256 hex digest')
      .transform((value) => value.toLowerCase())
      .nullable()
      .optional()
      .transform((value) => value ?? null),
  ),
});

export type CreatePolicyInput = z.infer<typeof createPolicySchema>;
export type UpdatePolicyInput = z.infer<typeof updatePolicySchema>;
export type ListPoliciesQuery = z.infer<typeof listPoliciesQuerySchema>;
export type PolicyIdParams = z.infer<typeof policyIdParamsSchema>;
export type PolicyVersionParams = z.infer<typeof policyVersionParamsSchema>;
export type ListChunksQuery = z.infer<typeof listChunksQuerySchema>;
export type CreatePolicyVersionInput = z.infer<typeof createPolicyVersionSchema>;
