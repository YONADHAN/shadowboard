import type { IngestionStage } from '../config/constants.js';
import { getDatabase } from '../database/connection.js';
import type { IngestionJobRow } from '../database/schema.js';

export interface CompletedJobStats {
  pageCount: number;
  emptyPageCount: number;
  chunkCount: number;
}

export interface IngestionJobWithVersionRow extends IngestionJobRow {
  policy_id: string;
  version_number: number;
}

const SELECT_WITH_VERSION = `
  SELECT j.*, v.policy_id AS policy_id, v.version_number AS version_number
  FROM ingestion_jobs j
  JOIN policy_versions v ON v.id = j.policy_version_id
`;

export const ingestionJobRepository = {
  create(id: string, policyVersionId: string, now: number): void {
    getDatabase()
      .prepare(
        `INSERT INTO ingestion_jobs (id, policy_version_id, status, stage, attempts, next_run_at, created_at, updated_at)
         VALUES (?, ?, 'PENDING', 'QUEUED', 0, ?, ?, ?)`,
      )
      .run(id, policyVersionId, now, now, now);
  },

  findById(id: string): IngestionJobRow | undefined {
    return getDatabase().prepare('SELECT * FROM ingestion_jobs WHERE id = ?').get(id) as IngestionJobRow | undefined;
  },

  findWithVersionById(id: string): IngestionJobWithVersionRow | undefined {
    return getDatabase().prepare(`${SELECT_WITH_VERSION} WHERE j.id = ?`).get(id) as IngestionJobWithVersionRow | undefined;
  },

  findWithVersionByVersionId(policyVersionId: string): IngestionJobWithVersionRow | undefined {
    return getDatabase().prepare(`${SELECT_WITH_VERSION} WHERE j.policy_version_id = ?`).get(policyVersionId) as
      | IngestionJobWithVersionRow
      | undefined;
  },

  claimNext(workerId: string, now: number): IngestionJobRow | undefined {
    return getDatabase()
      .prepare(
        `UPDATE ingestion_jobs
         SET status = 'PROCESSING',
             stage = 'VALIDATING',
             attempts = attempts + 1,
             worker_id = @workerId,
             heartbeat_at = @now,
             started_at = @now,
             completed_at = NULL,
             error_message = NULL,
             updated_at = @now
         WHERE id = (
           SELECT id FROM ingestion_jobs
           WHERE status = 'PENDING' AND next_run_at <= @now
           ORDER BY created_at, rowid
           LIMIT 1
         )
         AND status = 'PENDING'
         RETURNING *`,
      )
      .get({ workerId, now }) as IngestionJobRow | undefined;
  },

  recordStage(id: string, workerId: string, stage: IngestionStage, now: number): boolean {
    const result = getDatabase()
      .prepare(
        `UPDATE ingestion_jobs
         SET stage = ?, heartbeat_at = ?, updated_at = ?
         WHERE id = ? AND worker_id = ? AND status = 'PROCESSING'`,
      )
      .run(stage, now, now, id, workerId);
    return result.changes === 1;
  },

  markCompleted(id: string, workerId: string, stage: IngestionStage, stats: CompletedJobStats, now: number): boolean {
    const result = getDatabase()
      .prepare(
        `UPDATE ingestion_jobs
         SET status = 'COMPLETED', stage = @stage, page_count = @pageCount, empty_page_count = @emptyPageCount,
             chunk_count = @chunkCount, completed_at = @now, heartbeat_at = @now, error_message = NULL, updated_at = @now
         WHERE id = @id AND worker_id = @workerId AND status = 'PROCESSING'`,
      )
      .run({ id, workerId, stage, ...stats, now });
    return result.changes === 1;
  },

  scheduleRetry(id: string, workerId: string, errorMessage: string, nextRunAt: number, now: number): boolean {
    const result = getDatabase()
      .prepare(
        `UPDATE ingestion_jobs
         SET status = 'PENDING', stage = 'QUEUED', error_message = ?, next_run_at = ?, worker_id = NULL,
             heartbeat_at = NULL, updated_at = ?
         WHERE id = ? AND worker_id = ? AND status = 'PROCESSING'`,
      )
      .run(errorMessage, nextRunAt, now, id, workerId);
    return result.changes === 1;
  },

  markFailed(id: string, workerId: string, errorMessage: string, now: number): boolean {
    const result = getDatabase()
      .prepare(
        `UPDATE ingestion_jobs
         SET status = 'FAILED', error_message = ?, completed_at = ?, heartbeat_at = ?, updated_at = ?
         WHERE id = ? AND worker_id = ? AND status = 'PROCESSING'`,
      )
      .run(errorMessage, now, now, now, id, workerId);
    return result.changes === 1;
  },

  resetForManualRetry(id: string, now: number): boolean {
    const result = getDatabase()
      .prepare(
        `UPDATE ingestion_jobs
         SET status = 'PENDING', stage = 'QUEUED', attempts = 0, error_message = NULL, worker_id = NULL,
             heartbeat_at = NULL, started_at = NULL, completed_at = NULL, next_run_at = ?, updated_at = ?
         WHERE id = ? AND status = 'FAILED'`,
      )
      .run(now, now, id);
    return result.changes === 1;
  },

  findStaleProcessing(heartbeatCutoff: number): IngestionJobRow[] {
    return getDatabase()
      .prepare(`SELECT * FROM ingestion_jobs WHERE status = 'PROCESSING' AND heartbeat_at < ? ORDER BY created_at`)
      .all(heartbeatCutoff) as IngestionJobRow[];
  },

  requeueStale(id: string, heartbeatCutoff: number, now: number): boolean {
    const result = getDatabase()
      .prepare(
        `UPDATE ingestion_jobs
         SET status = 'PENDING', stage = 'QUEUED', worker_id = NULL, heartbeat_at = NULL, next_run_at = ?,
             error_message = 'Processing was interrupted and has been re-queued', updated_at = ?
         WHERE id = ? AND status = 'PROCESSING' AND heartbeat_at < ?`,
      )
      .run(now, now, id, heartbeatCutoff);
    return result.changes === 1;
  },

  failStale(id: string, heartbeatCutoff: number, errorMessage: string, now: number): boolean {
    const result = getDatabase()
      .prepare(
        `UPDATE ingestion_jobs
         SET status = 'FAILED', worker_id = NULL, error_message = ?, completed_at = ?, updated_at = ?
         WHERE id = ? AND status = 'PROCESSING' AND heartbeat_at < ?`,
      )
      .run(errorMessage, now, now, id, heartbeatCutoff);
    return result.changes === 1;
  },

  failUnfinishedForPolicy(policyId: string, errorMessage: string, now: number): number {
    return getDatabase()
      .prepare(
        `UPDATE ingestion_jobs
         SET status = 'FAILED', worker_id = NULL, error_message = ?, completed_at = ?, updated_at = ?
         WHERE status IN ('PENDING', 'PROCESSING')
           AND policy_version_id IN (SELECT id FROM policy_versions WHERE policy_id = ?)`,
      )
      .run(errorMessage, now, now, policyId).changes;
  },
};
