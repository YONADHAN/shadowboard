import type { ApiSuccessResponse } from '../common/api-response';
import type { IngestionJob } from '../ingestion/ingestion.contract';

export const POLICY_STATUSES = ['ACTIVE', 'INACTIVE', 'ARCHIVED'] as const;
export type PolicyStatus = (typeof POLICY_STATUSES)[number];

export const POLICY_CATEGORIES = [
  'SECURITY',
  'PRIVACY',
  'HR',
  'FINANCE',
  'LEGAL',
  'COMPLIANCE',
  'OPERATIONS',
  'IT',
  'HEALTH_SAFETY',
  'ETHICS',
  'OTHER',
] as const;
export type PolicyCategory = (typeof POLICY_CATEGORIES)[number];

export const INGESTION_STATUSES = ['PENDING', 'PROCESSING', 'READY', 'FAILED'] as const;
export type IngestionStatus = (typeof INGESTION_STATUSES)[number];

export const POLICY_LIMITS = {
  TITLE_MAX_LENGTH: 200,
  DESCRIPTION_MAX_LENGTH: 2000,
  FILENAME_MAX_LENGTH: 255,
} as const;

export const PDF_UPLOAD_RULES = {
  MAX_SIZE_MB: Number(import.meta.env.VITE_MAX_UPLOAD_SIZE_MB) || 20,
  ACCEPT: '.pdf,application/pdf',
  ALLOWED_MIME_TYPES: ['application/pdf', 'application/x-pdf', ''],
  UPLOAD_TIMEOUT_MS: 120000,
} as const;

export const CHUNK_PAGE_SIZE = 10;

export interface PolicyVersion {
  id: string;
  policyId: string;
  versionNumber: number;
  originalFilename: string | null;
  storagePath: string | null;
  fileHash: string | null;
  ingestionStatus: IngestionStatus;
  createdAt: string;
}

export interface Policy {
  id: string;
  title: string;
  description: string | null;
  category: PolicyCategory;
  status: PolicyStatus;
  currentVersion: PolicyVersion | null;
  createdBy: { id: string; name: string | null };
  createdAt: string;
  updatedAt: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface PolicyListData {
  items: Policy[];
  pagination: PaginationMeta;
}

export interface ListPoliciesParams {
  page?: number;
  limit?: number;
  search?: string;
  category?: PolicyCategory | '';
  status?: PolicyStatus | '';
}

export interface CreatePolicyRequest {
  title: string;
  description: string | null;
  category: PolicyCategory;
}

export interface UpdatePolicyRequest {
  title?: string;
  description?: string | null;
  category?: PolicyCategory;
}

export interface DeletedPolicy {
  id: string;
  deletedAt: string;
  removedIndexEntries: number;
}

export interface UploadPolicyVersionResult {
  jobId: string;
  policyId: string;
  versionId: string;
  versionNumber: number;
  status: 'PENDING';
}

export interface PolicyVersionDetails extends PolicyVersion {
  isCurrent: boolean;
  pageCount: number;
  chunkCount: number;
  latestJob: IngestionJob | null;
}

export interface PolicyChunk {
  id: string;
  policyId: string;
  policyVersionId: string;
  chunkIndex: number;
  content: string;
  sectionTitle: string | null;
  clauseIdentifier: string | null;
  pageStart: number;
  pageEnd: number;
  tokenCount: number;
  createdAt: string;
}

export interface PolicyChunkListData {
  items: PolicyChunk[];
  pagination: PaginationMeta;
}

export interface CreatePolicyVersionRequest {
  original_filename: string | null;
  storage_path: string | null;
  file_hash: string | null;
}

export type PolicyListResponse = ApiSuccessResponse<PolicyListData>;
export type PolicyResponse = ApiSuccessResponse<Policy>;
export type PolicyVersionResponse = ApiSuccessResponse<PolicyVersion>;
export type PolicyVersionListResponse = ApiSuccessResponse<PolicyVersion[]>;
export type DeletedPolicyResponse = ApiSuccessResponse<DeletedPolicy>;
export type UploadPolicyVersionResponse = ApiSuccessResponse<UploadPolicyVersionResult>;
export type PolicyVersionDetailsResponse = ApiSuccessResponse<PolicyVersionDetails>;
export type PolicyChunkListResponse = ApiSuccessResponse<PolicyChunkListData>;

export const POLICY_ERROR_CODES = {
  POLICY_NOT_FOUND: 'POLICY_NOT_FOUND',
  POLICY_VERSION_NOT_FOUND: 'POLICY_VERSION_NOT_FOUND',
} as const;
