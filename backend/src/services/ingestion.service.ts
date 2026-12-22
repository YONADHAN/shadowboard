import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import { ERROR_CODES, type IngestionJobStatus, type IngestionStage } from '../config/constants.js';
import { env } from '../config/env.js';
import { runInTransaction } from '../database/connection.js';
import { PdfExtractionError, readPdfPageCount } from '../intelligence/pdf-extractor.js';
import { ingestionJobRepository, type IngestionJobWithVersionRow } from '../repositories/ingestion-job.repository.js';
import { policyVersionRepository } from '../repositories/policy-version.repository.js';
import { policyRepository } from '../repositories/policy.repository.js';
import { ApiError } from '../utils/api-error.js';
import {
  buildPolicyDocumentPath,
  deleteFileIfExists,
  moveIntoStorage,
  writeUploadToTempFile,
  type TempUpload,
} from '../utils/file-storage.js';
import { hasPdfExtension, hasPdfSignature, isAllowedPdfMimeType, sanitizeOriginalFilename } from '../utils/file-validator.js';
import { logger } from '../utils/logger.js';
import { policyNotFound } from './policy.service.js';

export interface UploadedPdf {
  stream: Readable;
  filename: string;
  mimeType: string;
  isTruncated: () => boolean;
}

export interface UploadResult {
  jobId: string;
  policyId: string;
  versionId: string;
  versionNumber: number;
  status: IngestionJobStatus;
}

export interface IngestionJobDto {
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

function isoOrNull(timestamp: number | null): string | null {
  return timestamp === null ? null : new Date(timestamp).toISOString();
}

export function toIngestionJobDto(row: IngestionJobWithVersionRow): IngestionJobDto {
  return {
    id: row.id,
    policyId: row.policy_id,
    policyVersionId: row.policy_version_id,
    versionNumber: row.version_number,
    status: row.status,
    stage: row.stage,
    attempts: row.attempts,
    maxAttempts: env.INGESTION_MAX_ATTEMPTS,
    errorMessage: row.error_message,
    pageCount: row.page_count,
    emptyPageCount: row.empty_page_count,
    chunkCount: row.chunk_count,
    startedAt: isoOrNull(row.started_at),
    completedAt: isoOrNull(row.completed_at),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function invalidFile(message: string): ApiError {
  return ApiError.badRequest(message, ERROR_CODES.INVALID_FILE);
}

function isFileTooLargeError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE';
}

function fileTooLarge(): ApiError {
  return new ApiError(413, ERROR_CODES.FILE_TOO_LARGE, `The file exceeds the ${env.MAX_UPLOAD_SIZE_MB} MB limit`);
}

async function receiveUpload(upload: UploadedPdf): Promise<TempUpload> {
  let tempUpload: TempUpload;
  try {
    tempUpload = await writeUploadToTempFile(upload.stream);
  } catch (error) {
    if (isFileTooLargeError(error)) {
      throw fileTooLarge();
    }
    throw error;
  }
  if (upload.isTruncated()) {
    await deleteFileIfExists(tempUpload.tempPath);
    throw fileTooLarge();
  }
  return tempUpload;
}

async function assertReadablePdf(tempUpload: TempUpload): Promise<void> {
  if (tempUpload.sizeBytes === 0 || !hasPdfSignature(tempUpload.firstBytes)) {
    throw invalidFile('The file content is not a PDF');
  }
  try {
    const pageCount = await readPdfPageCount(tempUpload.tempPath);
    if (pageCount === 0) {
      throw invalidFile('The PDF contains no pages');
    }
  } catch (error) {
    if (error instanceof PdfExtractionError) {
      throw invalidFile(error.message);
    }
    throw error;
  }
}

function assertNotDuplicate(policyId: string, fileHash: string): void {
  const duplicate = policyVersionRepository.findActiveByFileHash(policyId, fileHash);
  if (duplicate) {
    throw new ApiError(
      409,
      ERROR_CODES.DUPLICATE_DOCUMENT,
      `This document was already uploaded as version ${duplicate.version_number} of this policy`,
    );
  }
}

function createVersionAndJob(policyId: string, versionId: string, jobId: string, filename: string, storagePath: string, fileHash: string) {
  return runInTransaction(() => {
    if (!policyRepository.exists(policyId)) {
      throw policyNotFound();
    }
    assertNotDuplicate(policyId, fileHash);
    const now = Date.now();
    const versionNumber = policyVersionRepository.nextVersionNumber(policyId);
    policyVersionRepository.create({
      id: versionId,
      policyId,
      versionNumber,
      originalFilename: filename,
      storagePath,
      fileHash,
      now,
    });
    ingestionJobRepository.create(jobId, versionId, now);
    policyRepository.touch(policyId, now);
    return versionNumber;
  });
}

function jobNotFound(): ApiError {
  return new ApiError(404, ERROR_CODES.INGESTION_JOB_NOT_FOUND, 'Ingestion job not found');
}

export const ingestionService = {
  async uploadPolicyVersion(policyId: string, upload: UploadedPdf, actorId: string): Promise<UploadResult> {
    if (!policyRepository.exists(policyId)) {
      upload.stream.resume();
      throw policyNotFound();
    }
    if (!hasPdfExtension(upload.filename) || !isAllowedPdfMimeType(upload.mimeType)) {
      upload.stream.resume();
      throw invalidFile('Only PDF files (.pdf, application/pdf) are accepted');
    }

    const tempUpload = await receiveUpload(upload);
    const versionId = randomUUID();
    const jobId = randomUUID();
    const storagePath = buildPolicyDocumentPath(policyId, versionId);
    let storedFilePath: string | null = null;

    try {
      await assertReadablePdf(tempUpload);
      assertNotDuplicate(policyId, tempUpload.sha256);
      storedFilePath = await moveIntoStorage(tempUpload.tempPath, storagePath);
      const filename = sanitizeOriginalFilename(upload.filename);
      const versionNumber = createVersionAndJob(policyId, versionId, jobId, filename, storagePath, tempUpload.sha256);
      logger.info(
        { policyId, policyVersionId: versionId, jobId, actorId, sizeBytes: tempUpload.sizeBytes, versionNumber },
        'Policy document uploaded',
      );
      return { jobId, policyId, versionId, versionNumber, status: 'PENDING' };
    } catch (error) {
      await deleteFileIfExists(storedFilePath ?? tempUpload.tempPath);
      throw error;
    }
  },

  getJob(jobId: string): IngestionJobDto {
    const job = ingestionJobRepository.findWithVersionById(jobId);
    if (!job) {
      throw jobNotFound();
    }
    return toIngestionJobDto(job);
  },

  retryJob(jobId: string, actorId: string): IngestionJobDto {
    const job = runInTransaction(() => {
      const existing = ingestionJobRepository.findWithVersionById(jobId);
      if (!existing) {
        throw jobNotFound();
      }
      if (!policyRepository.exists(existing.policy_id)) {
        throw new ApiError(409, ERROR_CODES.INGESTION_JOB_NOT_RETRYABLE, 'The policy for this job was deleted');
      }
      if (existing.status !== 'FAILED') {
        throw new ApiError(409, ERROR_CODES.INGESTION_JOB_NOT_RETRYABLE, `Only FAILED jobs can be retried; this job is ${existing.status}`);
      }
      ingestionJobRepository.resetForManualRetry(jobId, Date.now());
      policyVersionRepository.updateIngestionStatus(existing.policy_version_id, 'PENDING');
      return ingestionJobRepository.findWithVersionById(jobId);
    });
    if (!job) {
      throw jobNotFound();
    }
    logger.info({ jobId, policyVersionId: job.policy_version_id, actorId }, 'Ingestion job queued for retry');
    return toIngestionJobDto(job);
  },
};
