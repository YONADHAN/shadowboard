import { ERROR_CODES } from '../config/constants.js';
import type { PolicyChunkRow, PolicyVersionRow } from '../database/schema.js';
import { chunkRepository } from '../repositories/chunk.repository.js';
import { ingestionJobRepository } from '../repositories/ingestion-job.repository.js';
import { policyVersionPageRepository } from '../repositories/policy-version-page.repository.js';
import { policyVersionRepository } from '../repositories/policy-version.repository.js';
import { policyRepository } from '../repositories/policy.repository.js';
import type { ListChunksQuery } from '../schemas/policy.schema.js';
import { ApiError } from '../utils/api-error.js';
import { toIngestionJobDto, type IngestionJobDto } from './ingestion.service.js';
import { buildPagination, policyNotFound, toPolicyVersionDto, type PaginationMeta, type PolicyVersionDto } from './policy.service.js';

export interface PolicyVersionDetailsDto extends PolicyVersionDto {
  isCurrent: boolean;
  pageCount: number;
  chunkCount: number;
  latestJob: IngestionJobDto | null;
}

export interface PolicyChunkDto {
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

export interface PolicyChunkListResult {
  items: PolicyChunkDto[];
  pagination: PaginationMeta;
}

function toPolicyChunkDto(row: PolicyChunkRow): PolicyChunkDto {
  return {
    id: row.id,
    policyId: row.policy_id,
    policyVersionId: row.policy_version_id,
    chunkIndex: row.chunk_index,
    content: row.content,
    sectionTitle: row.section_title,
    clauseIdentifier: row.clause_identifier,
    pageStart: row.page_start,
    pageEnd: row.page_end,
    tokenCount: row.token_count,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function findVersionOrThrow(policyId: string, versionId: string): { version: PolicyVersionRow; currentVersionId: string | null } {
  const policy = policyRepository.findById(policyId);
  if (!policy || policy.deleted_at !== null) {
    throw policyNotFound();
  }
  const version = policyVersionRepository.findByIdForPolicy(policyId, versionId);
  if (!version) {
    throw new ApiError(404, ERROR_CODES.POLICY_VERSION_NOT_FOUND, 'Policy version not found');
  }
  return { version, currentVersionId: policy.current_version_id };
}

export const policyVersionService = {
  getVersionDetails(policyId: string, versionId: string): PolicyVersionDetailsDto {
    const { version, currentVersionId } = findVersionOrThrow(policyId, versionId);
    const job = ingestionJobRepository.findWithVersionByVersionId(version.id);
    return {
      ...toPolicyVersionDto(version),
      isCurrent: currentVersionId === version.id,
      pageCount: policyVersionPageRepository.countForVersion(version.id),
      chunkCount: chunkRepository.countForVersion(version.id),
      latestJob: job ? toIngestionJobDto(job) : null,
    };
  },

  listChunks(policyId: string, versionId: string, query: ListChunksQuery): PolicyChunkListResult {
    const { version } = findVersionOrThrow(policyId, versionId);
    const total = chunkRepository.countForVersion(version.id);
    const items = chunkRepository.listForVersion(version.id, query.limit, (query.page - 1) * query.limit).map(toPolicyChunkDto);
    return { items, pagination: buildPagination(query.page, query.limit, total) };
  },
};
