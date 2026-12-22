import { access } from 'node:fs/promises';
import type { IngestionStage } from '../config/constants.js';
import { env } from '../config/env.js';
import { runInTransaction } from '../database/connection.js';
import type { IngestionJobRow, PolicyVersionRow } from '../database/schema.js';
import { chunkDocument, type ChunkDraft } from '../intelligence/chunker.js';
import { embedder, getEmbeddingModelName } from '../intelligence/embedder.js';
import { PdfExtractionError, extractPdfText } from '../intelligence/pdf-extractor.js';
import { normalizeDocument, type PageText } from '../intelligence/text-normalizer.js';
import { ingestionJobRepository } from '../repositories/ingestion-job.repository.js';
import { policyVersionRepository } from '../repositories/policy-version.repository.js';
import { resolveStoragePath } from '../utils/file-storage.js';
import { logger } from '../utils/logger.js';
import {
  PublicationAbortedError,
  discardUnpublishedVersionData,
  publishPreparedVersion,
  type PreparedChunk,
  type PreparedVersion,
  type PublicationResult,
} from './version-publication.service.js';

class JobLostError extends Error {
  constructor() {
    super('The ingestion job is no longer owned by this worker');
    this.name = 'JobLostError';
  }
}

class PermanentIngestionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PermanentIngestionError';
  }
}

interface JobContext {
  job: IngestionJobRow;
  workerId: string;
  version: PolicyVersionRow;
  stage: IngestionStage;
  stageStartedAt: number;
}

function embeddingInput(sectionTitle: string | null, content: string): string {
  return sectionTitle ? `${sectionTitle}\n${content}` : content;
}

async function embedChunks(drafts: ChunkDraft[]): Promise<PreparedChunk[]> {
  const embeddings = await embedder.embedTexts(drafts.map((draft) => embeddingInput(draft.sectionTitle, draft.content)));
  return drafts.map((draft, index) => {
    const embedding = embeddings[index];
    if (!embedding) {
      throw new Error('The embedding model returned fewer embeddings than chunks');
    }
    return { ...draft, embedding };
  });
}

export async function prepareVersionFromPages(policyId: string, versionId: string, pages: PageText[]): Promise<PreparedVersion> {
  const normalized = normalizeDocument(pages);
  const chunks = await embedChunks(chunkDocument(normalized.pages));
  return { policyId, versionId, pages: normalized.pages, chunks, embeddingModel: getEmbeddingModelName() };
}

function logContext(context: JobContext) {
  return { jobId: context.job.id, policyId: context.version.policy_id, policyVersionId: context.version.id, attempt: context.job.attempts };
}

function enterStage(context: JobContext, stage: IngestionStage): void {
  const now = Date.now();
  logger.info({ ...logContext(context), stage: context.stage, durationMs: now - context.stageStartedAt, success: true }, 'Ingestion stage finished');
  if (!ingestionJobRepository.recordStage(context.job.id, context.workerId, stage, now)) {
    throw new JobLostError();
  }
  context.stage = stage;
  context.stageStartedAt = now;
}

async function readStoredDocumentPath(version: PolicyVersionRow): Promise<string> {
  if (!version.storage_path) {
    throw new PermanentIngestionError('This version has no stored document to process');
  }
  const filePath = resolveStoragePath(version.storage_path);
  try {
    await access(filePath);
  } catch {
    throw new PermanentIngestionError('The stored document for this version could not be found');
  }
  return filePath;
}

async function runStages(context: JobContext): Promise<PublicationResult> {
  const filePath = await readStoredDocumentPath(context.version);

  enterStage(context, 'EXTRACTING');
  const extraction = await extractPdfText(filePath);

  enterStage(context, 'NORMALIZING');
  const pages = extraction.pages.map((page) => ({ pageNumber: page.pageNumber, text: page.text }));
  const normalized = normalizeDocument(pages);

  enterStage(context, 'CHUNKING');
  const drafts = chunkDocument(normalized.pages);
  if (drafts.length === 0) {
    throw new PermanentIngestionError('No text chunks could be produced from the document');
  }

  enterStage(context, 'EMBEDDING');
  const chunks = await embedChunks(drafts);

  enterStage(context, 'INDEXING');
  const prepared: PreparedVersion = {
    policyId: context.version.policy_id,
    versionId: context.version.id,
    pages: normalized.pages,
    chunks,
    embeddingModel: getEmbeddingModelName(),
  };
  return publishPreparedVersion(prepared, {
    jobId: context.job.id,
    workerId: context.workerId,
    emptyPageCount: extraction.emptyPageNumbers.length,
  });
}

function isPermanent(error: unknown): boolean {
  if (error instanceof PdfExtractionError || error instanceof PermanentIngestionError) {
    return true;
  }
  return error instanceof PublicationAbortedError && error.reason !== 'JOB_LOST';
}

function describeFailure(error: unknown, stage: IngestionStage): string {
  if (isPermanent(error) && error instanceof Error) {
    return error.message;
  }
  return `Processing failed during the ${stage.toLowerCase()} stage`;
}

function retryDelayMs(attempts: number): number {
  return env.INGESTION_RETRY_DELAY_SECONDS * 1000 * 2 ** Math.max(0, attempts - 1);
}

function failJob(context: JobContext, message: string): boolean {
  return runInTransaction(() => {
    const now = Date.now();
    if (!ingestionJobRepository.markFailed(context.job.id, context.workerId, message, now)) {
      return false;
    }
    const version = policyVersionRepository.findById(context.version.id);
    if (version && version.ingestion_status !== 'READY') {
      policyVersionRepository.updateIngestionStatus(version.id, 'FAILED');
    }
    return true;
  });
}

function scheduleRetry(context: JobContext, message: string): boolean {
  return runInTransaction(() => {
    const now = Date.now();
    const nextRunAt = now + retryDelayMs(context.job.attempts);
    if (!ingestionJobRepository.scheduleRetry(context.job.id, context.workerId, message, nextRunAt, now)) {
      return false;
    }
    const version = policyVersionRepository.findById(context.version.id);
    if (version && version.ingestion_status !== 'READY') {
      policyVersionRepository.updateIngestionStatus(version.id, 'PENDING');
    }
    return true;
  });
}

function handleFailure(context: JobContext, error: unknown): void {
  const durationMs = Date.now() - context.stageStartedAt;
  if (error instanceof JobLostError || (error instanceof PublicationAbortedError && error.reason === 'JOB_LOST')) {
    logger.warn({ ...logContext(context), stage: context.stage, durationMs, success: false }, 'Ingestion job lost its lease; stopping');
    return;
  }
  discardUnpublishedVersionData(context.version.id);
  const message = describeFailure(error, context.stage);
  const permanent = isPermanent(error);
  const canRetry = !permanent && context.job.attempts < env.INGESTION_MAX_ATTEMPTS;
  const recorded = canRetry ? scheduleRetry(context, message) : failJob(context, message);
  const errorDetails = error instanceof Error ? { name: error.name, message: error.message } : { message: String(error) };
  logger.warn(
    { ...logContext(context), stage: context.stage, durationMs, success: false, permanent, willRetry: canRetry && recorded, error: errorDetails },
    'Ingestion stage failed',
  );
}

export async function processClaimedJob(job: IngestionJobRow, workerId: string): Promise<PublicationResult | null> {
  const version = policyVersionRepository.findById(job.policy_version_id);
  if (!version) {
    ingestionJobRepository.markFailed(job.id, workerId, 'The policy version for this job no longer exists', Date.now());
    logger.warn({ jobId: job.id, policyVersionId: job.policy_version_id, success: false }, 'Ingestion job has no version');
    return null;
  }
  const context: JobContext = { job, workerId, version, stage: 'VALIDATING', stageStartedAt: Date.now() };
  const jobStartedAt = context.stageStartedAt;
  logger.info({ ...logContext(context), stage: context.stage }, 'Ingestion job started');
  try {
    if (version.ingestion_status !== 'READY') {
      policyVersionRepository.updateIngestionStatus(version.id, 'PROCESSING');
    }
    const result = await runStages(context);
    logger.info(
      { ...logContext(context), stage: result.outcome, durationMs: Date.now() - jobStartedAt, success: true, chunkCount: result.chunkCount },
      result.outcome === 'PUBLISHED' ? 'Policy version published' : 'Policy version stored without replacing a newer current version',
    );
    return result;
  } catch (error) {
    handleFailure(context, error);
    return null;
  }
}
