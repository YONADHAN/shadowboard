import type { ApiSuccessResponse } from '../common/api-response';

export const INGESTION_JOB_STATUSES = ['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'] as const;
export type IngestionJobStatus = (typeof INGESTION_JOB_STATUSES)[number];

export const ACTIVE_INGESTION_JOB_STATUSES: readonly IngestionJobStatus[] = ['PENDING', 'PROCESSING'];

export const INGESTION_STAGES = [
  'QUEUED',
  'VALIDATING',
  'EXTRACTING',
  'NORMALIZING',
  'CHUNKING',
  'EMBEDDING',
  'INDEXING',
  'PUBLISHED',
  'STORED',
] as const;
export type IngestionStage = (typeof INGESTION_STAGES)[number];

export const INGESTION_POLL_INTERVAL_MS = 2000;

export interface IngestionJob {
  id: string;
  policyId: string;
  policyVersionId: string;
  versionNumber: number;
  status: IngestionJobStatus;
  stage: IngestionStage;
  attempts: number;
  maxAttempts: number;
  errorMessage: string | null;
  pageCount: number | null;
  emptyPageCount: number | null;
  chunkCount: number | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type IngestionJobResponse = ApiSuccessResponse<IngestionJob>;
