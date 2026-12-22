import { z } from 'zod';

export const ingestionJobParamsSchema = z.strictObject({
  jobId: z.uuid({ error: 'Job id must be a valid UUID' }),
});

export type IngestionJobParams = z.infer<typeof ingestionJobParamsSchema>;
