import { randomUUID } from 'node:crypto';
import { runInTransaction } from '../database/connection.js';
import type { ChunkDraft } from '../intelligence/chunker.js';
import { addChunksToFtsIndex, removeVersionFromFtsIndex } from '../intelligence/fts-indexer.js';
import type { NormalizedPage } from '../intelligence/text-normalizer.js';
import { addChunkVectors, removeVersionVectors } from '../intelligence/vector-indexer.js';
import { chunkRepository } from '../repositories/chunk.repository.js';
import { ingestionJobRepository } from '../repositories/ingestion-job.repository.js';
import { policyVersionPageRepository } from '../repositories/policy-version-page.repository.js';
import { policyVersionRepository } from '../repositories/policy-version.repository.js';
import { policyRepository } from '../repositories/policy.repository.js';

export interface PreparedChunk extends ChunkDraft {
  embedding: Float32Array;
}

export interface PreparedVersion {
  policyId: string;
  versionId: string;
  pages: NormalizedPage[];
  chunks: PreparedChunk[];
  embeddingModel: string;
}

export interface PublishingJob {
  jobId: string;
  workerId: string;
  emptyPageCount: number;
}

export type PublicationOutcome = 'PUBLISHED' | 'STORED';

export interface PublicationResult {
  outcome: PublicationOutcome;
  chunkCount: number;
  previousVersionId: string | null;
}

export type PublicationAbortReason = 'POLICY_DELETED' | 'VERSION_NOT_FOUND' | 'ALREADY_PUBLISHED' | 'NO_CHUNKS' | 'JOB_LOST';

export class PublicationAbortedError extends Error {
  readonly reason: PublicationAbortReason;

  constructor(reason: PublicationAbortReason, message: string) {
    super(message);
    this.name = 'PublicationAbortedError';
    this.reason = reason;
  }
}

function toEmbeddingBuffer(embedding: Float32Array): Buffer {
  return Buffer.from(embedding.buffer, embedding.byteOffset, embedding.byteLength);
}

function clearVersionData(versionId: string): void {
  removeVersionFromFtsIndex(versionId);
  removeVersionVectors(versionId);
  chunkRepository.deleteForVersion(versionId);
  policyVersionPageRepository.deleteForVersion(versionId);
}

function shouldBecomeCurrent(currentVersionId: string | null, versionNumber: number): boolean {
  if (!currentVersionId) {
    return true;
  }
  const current = policyVersionRepository.findById(currentVersionId);
  return !current || versionNumber > current.version_number;
}

export function discardUnpublishedVersionData(versionId: string): void {
  runInTransaction(() => {
    const version = policyVersionRepository.findById(versionId);
    if (version && version.ingestion_status !== 'READY') {
      clearVersionData(versionId);
    }
  });
}

export function publishPreparedVersion(prepared: PreparedVersion, job?: PublishingJob): PublicationResult {
  if (prepared.chunks.length === 0) {
    throw new PublicationAbortedError('NO_CHUNKS', 'No text chunks could be produced from the document');
  }
  return runInTransaction(() => {
    const now = Date.now();
    const policy = policyRepository.findById(prepared.policyId);
    if (!policy || policy.deleted_at !== null) {
      throw new PublicationAbortedError('POLICY_DELETED', 'The policy was deleted before ingestion finished');
    }
    const version = policyVersionRepository.findByIdForPolicy(prepared.policyId, prepared.versionId);
    if (!version) {
      throw new PublicationAbortedError('VERSION_NOT_FOUND', 'The policy version no longer exists');
    }
    if (version.ingestion_status === 'READY') {
      throw new PublicationAbortedError('ALREADY_PUBLISHED', 'The policy version has already been published');
    }

    clearVersionData(version.id);
    for (const page of prepared.pages) {
      policyVersionPageRepository.insert({
        policyVersionId: version.id,
        pageNumber: page.pageNumber,
        rawText: page.rawText,
        normalizedText: page.normalizedText,
      });
    }
    const identifiedChunks = prepared.chunks.map((chunk) => ({ id: randomUUID(), chunk }));
    for (const { id, chunk } of identifiedChunks) {
      chunkRepository.insert(
        {
          id,
          policy_id: prepared.policyId,
          policy_version_id: version.id,
          chunk_index: chunk.chunkIndex,
          content: chunk.content,
          section_title: chunk.sectionTitle,
          clause_identifier: chunk.clauseIdentifier,
          page_start: chunk.pageStart,
          page_end: chunk.pageEnd,
          token_count: chunk.tokenCount,
          embedding: toEmbeddingBuffer(chunk.embedding),
          embedding_model: prepared.embeddingModel,
        },
        now,
      );
    }
    policyVersionRepository.updateIngestionStatus(version.id, 'READY');

    const previousVersionId = policy.current_version_id;
    const becomesCurrent = shouldBecomeCurrent(previousVersionId, version.version_number);
    if (becomesCurrent) {
      if (previousVersionId) {
        removeVersionFromFtsIndex(previousVersionId);
        removeVersionVectors(previousVersionId);
      }
      addChunksToFtsIndex(
        identifiedChunks.map(({ id, chunk }) => ({
          chunkId: id,
          policyId: prepared.policyId,
          policyVersionId: version.id,
          content: chunk.content,
          sectionTitle: chunk.sectionTitle,
          clauseIdentifier: chunk.clauseIdentifier,
        })),
      );
      addChunkVectors(identifiedChunks.map(({ id, chunk }) => ({ chunkId: id, embedding: chunk.embedding })));
      policyRepository.setCurrentVersion(prepared.policyId, version.id, now);
    }

    const outcome: PublicationOutcome = becomesCurrent ? 'PUBLISHED' : 'STORED';
    if (job) {
      const stats = { pageCount: prepared.pages.length, emptyPageCount: job.emptyPageCount, chunkCount: prepared.chunks.length };
      if (!ingestionJobRepository.markCompleted(job.jobId, job.workerId, outcome, stats, now)) {
        throw new PublicationAbortedError('JOB_LOST', 'The ingestion job is no longer owned by this worker');
      }
    }
    return { outcome, chunkCount: prepared.chunks.length, previousVersionId: becomesCurrent ? previousVersionId : null };
  });
}
