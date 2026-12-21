import type { ApiSuccessResponse } from '../common/api-response';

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

export interface CreatePolicyVersionRequest {
  original_filename: string | null;
  storage_path: string | null;
  file_hash: string | null;
}

export type PolicyListResponse = ApiSuccessResponse<PolicyListData>;
export type PolicyResponse = ApiSuccessResponse<Policy>;
export type PolicyVersionResponse = ApiSuccessResponse<PolicyVersion>;
export type PolicyVersionListResponse = ApiSuccessResponse<PolicyVersion[]>;

export const POLICY_ERROR_CODES = {
  POLICY_NOT_FOUND: 'POLICY_NOT_FOUND',
} as const;
