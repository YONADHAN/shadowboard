import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { env } from '../config/env.js';
import { runInTransaction } from '../database/connection.js';
import { ingestionJobRepository } from '../repositories/ingestion-job.repository.js';
import { policyVersionRepository } from '../repositories/policy-version.repository.js';
import { logger } from '../utils/logger.js';
import { processClaimedJob } from './ingestion-pipeline.service.js';

export interface StaleRecoveryResult {
  requeued: number;
  failed: number;
}

export interface IngestionWorker {
  readonly workerId: string;
  stop(): Promise<void>;
}

export function createWorkerId(): string {
  return `${hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;
}

function setVersionStatusUnlessReady(versionId: string, status: 'PENDING' | 'FAILED'): void {
  const version = policyVersionRepository.findById(versionId);
  if (version && version.ingestion_status !== 'READY') {
    policyVersionRepository.updateIngestionStatus(versionId, status);
  }
}

export function recoverStaleJobs(now = Date.now()): StaleRecoveryResult {
  const cutoff = now - env.INGESTION_LEASE_SECONDS * 1000;
  const result: StaleRecoveryResult = { requeued: 0, failed: 0 };
  for (const job of ingestionJobRepository.findStaleProcessing(cutoff)) {
    runInTransaction(() => {
      if (job.attempts >= env.INGESTION_MAX_ATTEMPTS) {
        const message = `Processing was interrupted ${job.attempts} times and will not be retried automatically`;
        if (ingestionJobRepository.failStale(job.id, cutoff, message, now)) {
          setVersionStatusUnlessReady(job.policy_version_id, 'FAILED');
          result.failed += 1;
        }
      } else if (ingestionJobRepository.requeueStale(job.id, cutoff, now)) {
        setVersionStatusUnlessReady(job.policy_version_id, 'PENDING');
        result.requeued += 1;
      }
    });
  }
  if (result.requeued > 0 || result.failed > 0) {
    logger.warn(result, 'Recovered interrupted ingestion jobs');
  }
  return result;
}

export async function processNextJob(workerId: string): Promise<boolean> {
  const job = ingestionJobRepository.claimNext(workerId, Date.now());
  if (!job) {
    return false;
  }
  await processClaimedJob(job, workerId);
  return true;
}

export function startIngestionWorker(workerId = createWorkerId()): IngestionWorker {
  let stopped = false;
  let timer: NodeJS.Timeout | null = null;
  let running: Promise<void> = Promise.resolve();

  const tick = async () => {
    try {
      recoverStaleJobs();
      while (!stopped && (await processNextJob(workerId))) {
        continue;
      }
    } catch (error) {
      logger.error({ err: error, workerId }, 'Ingestion worker iteration failed');
    }
  };

  const schedule = () => {
    if (stopped) {
      return;
    }
    timer = setTimeout(() => {
      running = tick().finally(schedule);
    }, env.INGESTION_POLL_INTERVAL_MS);
  };

  running = tick().finally(schedule);
  logger.info({ workerId, pollIntervalMs: env.INGESTION_POLL_INTERVAL_MS }, 'Ingestion worker started');

  return {
    workerId,
    async stop() {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
      }
      await running;
      logger.info({ workerId }, 'Ingestion worker stopped');
    },
  };
}
