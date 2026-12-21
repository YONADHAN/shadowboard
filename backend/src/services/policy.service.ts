import { randomUUID } from 'node:crypto';
import { ERROR_CODES, type IngestionStatus, type PolicyStatus } from '../config/constants.js';
import { runInTransaction } from '../database/connection.js';
import type { PolicyVersionRow } from '../database/schema.js';
import { policyVersionRepository } from '../repositories/policy-version.repository.js';
import { policyRepository, type PolicyWithRelationsRow } from '../repositories/policy.repository.js';
import type { CreatePolicyInput, CreatePolicyVersionInput, ListPoliciesQuery } from '../schemas/policy.schema.js';
import { ApiError } from '../utils/api-error.js';
import { logger } from '../utils/logger.js';

export interface PolicyVersionDto {
  id: string;
  policyId: string;
  versionNumber: number;
  originalFilename: string | null;
  storagePath: string | null;
  fileHash: string | null;
  ingestionStatus: IngestionStatus;
  createdAt: string;
}

export interface PolicyDto {
  id: string;
  title: string;
  description: string | null;
  category: string;
  status: PolicyStatus;
  currentVersion: PolicyVersionDto | null;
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

export interface PolicyListResult {
  items: PolicyDto[];
  pagination: PaginationMeta;
}

function iso(timestamp: number): string {
  return new Date(timestamp).toISOString();
}

export function toPolicyVersionDto(row: PolicyVersionRow): PolicyVersionDto {
  return {
    id: row.id,
    policyId: row.policy_id,
    versionNumber: row.version_number,
    originalFilename: row.original_filename,
    storagePath: row.storage_path,
    fileHash: row.file_hash,
    ingestionStatus: row.ingestion_status,
    createdAt: iso(row.created_at),
  };
}

function currentVersionFrom(row: PolicyWithRelationsRow): PolicyVersionDto | null {
  if (row.cv_id === null || row.cv_ingestion_status !== 'READY') {
    return null;
  }
  return toPolicyVersionDto({
    id: row.cv_id,
    policy_id: row.id,
    version_number: row.cv_version_number as number,
    original_filename: row.cv_original_filename,
    storage_path: row.cv_storage_path,
    file_hash: row.cv_file_hash,
    ingestion_status: row.cv_ingestion_status,
    created_at: row.cv_created_at as number,
  });
}

export function toPolicyDto(row: PolicyWithRelationsRow): PolicyDto {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    status: row.status,
    currentVersion: currentVersionFrom(row),
    createdBy: { id: row.created_by, name: row.creator_name },
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

function policyNotFound(): ApiError {
  return new ApiError(404, ERROR_CODES.POLICY_NOT_FOUND, 'Policy not found');
}

function isUniqueVersionViolation(error: unknown): boolean {
  return (
    error instanceof Error &&
    'code' in error &&
    (error as { code: string }).code === 'SQLITE_CONSTRAINT_UNIQUE' &&
    error.message.includes('policy_versions')
  );
}

export const policyService = {
  createPolicy(input: CreatePolicyInput, actorId: string): PolicyDto {
    const id = randomUUID();
    const row = runInTransaction(() => {
      policyRepository.create({
        id,
        title: input.title,
        description: input.description,
        category: input.category,
        status: 'ACTIVE',
        createdBy: actorId,
        now: Date.now(),
      });
      return policyRepository.findWithRelationsById(id);
    });
    if (!row) {
      throw ApiError.internal('Policy could not be created');
    }
    logger.info({ policyId: id, actorId }, 'Policy created');
    return toPolicyDto(row);
  },

  listPolicies(query: ListPoliciesQuery): PolicyListResult {
    const filters = { search: query.search, category: query.category, status: query.status };
    const total = policyRepository.count(filters);
    const totalPages = Math.max(1, Math.ceil(total / query.limit));
    const items = policyRepository.list(filters, query.limit, (query.page - 1) * query.limit).map(toPolicyDto);
    return {
      items,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages,
        hasNextPage: query.page < totalPages,
        hasPreviousPage: query.page > 1,
      },
    };
  },

  getPolicy(policyId: string): PolicyDto {
    const row = policyRepository.findWithRelationsById(policyId);
    if (!row) {
      throw policyNotFound();
    }
    return toPolicyDto(row);
  },

  createVersion(policyId: string, input: CreatePolicyVersionInput, actorId: string): PolicyVersionDto {
    let version: PolicyVersionRow | undefined;
    try {
      version = runInTransaction(() => {
        if (!policyRepository.exists(policyId)) {
          return undefined;
        }
        const now = Date.now();
        const id = randomUUID();
        policyVersionRepository.create({
          id,
          policyId,
          versionNumber: policyVersionRepository.nextVersionNumber(policyId),
          originalFilename: input.original_filename,
          storagePath: input.storage_path,
          fileHash: input.file_hash,
          now,
        });
        policyRepository.touch(policyId, now);
        return policyVersionRepository.findById(id);
      });
    } catch (error) {
      if (isUniqueVersionViolation(error)) {
        throw ApiError.conflict('Another version was created at the same time. Please retry.');
      }
      throw error;
    }
    if (!version) {
      throw policyNotFound();
    }
    logger.info({ policyId, versionId: version.id, versionNumber: version.version_number, actorId }, 'Policy version created');
    return toPolicyVersionDto(version);
  },

  listVersions(policyId: string): PolicyVersionDto[] {
    const versions = runInTransaction(() =>
      policyRepository.exists(policyId) ? policyVersionRepository.listByPolicy(policyId) : undefined,
    );
    if (!versions) {
      throw policyNotFound();
    }
    return versions.map(toPolicyVersionDto);
  },

  completeVersionIngestion(versionId: string): PolicyDto {
    const policyId = runInTransaction(() => {
      const version = policyVersionRepository.findById(versionId);
      if (!version) {
        throw new ApiError(404, ERROR_CODES.POLICY_VERSION_NOT_FOUND, 'Policy version not found');
      }
      if (version.ingestion_status !== 'READY') {
        policyVersionRepository.updateIngestionStatus(version.id, 'READY');
      }
      const latestReady = policyVersionRepository.findLatestReady(version.policy_id);
      const policy = policyRepository.findById(version.policy_id);
      if (latestReady && policy && policy.current_version_id !== latestReady.id) {
        policyRepository.setCurrentVersion(version.policy_id, latestReady.id, Date.now());
      }
      return version.policy_id;
    });
    return this.getPolicy(policyId);
  },
};
