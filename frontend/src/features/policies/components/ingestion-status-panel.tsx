import { ErrorState } from '../../../components/common/error-state';
import { FormAlert } from '../../../components/common/form-alert';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { Skeleton } from '../../../components/ui/skeleton';
import { Spinner } from '../../../components/ui/spinner';
import type { IngestionJob, IngestionJobStatus, IngestionStage } from '../../../contracts/ingestion/ingestion.contract';
import { isActiveIngestionStatus, useIngestionJob, useRetryIngestionJobMutation } from '../../../hooks/use-ingestion';
import { formatDateTime, formatEnumLabel, getApiErrorMessage } from '../../../lib/utils';

const jobStatusTone = {
  PENDING: 'warning',
  PROCESSING: 'info',
  COMPLETED: 'success',
  FAILED: 'danger',
} as const satisfies Record<IngestionJobStatus, string>;

const stageLabels: Record<IngestionStage, string> = {
  QUEUED: 'Waiting in queue',
  VALIDATING: 'Validating document',
  EXTRACTING: 'Extracting text',
  NORMALIZING: 'Cleaning text',
  CHUNKING: 'Splitting into clauses',
  EMBEDDING: 'Creating embeddings',
  INDEXING: 'Publishing to search indexes',
  PUBLISHED: 'Published as current version',
  STORED: 'Stored (a newer version is current)',
};

function JobFacts({ job }: { job: IngestionJob }) {
  const facts: Array<[string, string]> = [
    ['Stage', stageLabels[job.stage]],
    ['Attempts', `${job.attempts} of ${job.maxAttempts}`],
    ['Queued', formatDateTime(job.createdAt)],
  ];
  if (job.startedAt) {
    facts.push(['Started', formatDateTime(job.startedAt)]);
  }
  if (job.completedAt) {
    facts.push([job.status === 'FAILED' ? 'Failed' : 'Finished', formatDateTime(job.completedAt)]);
  }
  if (job.pageCount !== null) {
    facts.push(['Pages', job.emptyPageCount ? `${job.pageCount} (${job.emptyPageCount} without text)` : String(job.pageCount)]);
  }
  if (job.chunkCount !== null) {
    facts.push(['Chunks', String(job.chunkCount)]);
  }
  return (
    <dl className="mt-3 space-y-2 text-sm">
      {facts.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4">
          <dt className="text-slate-500">{label}</dt>
          <dd className="text-right text-slate-900">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function IngestionStatusPanel({ jobId, policyId }: { jobId: string; policyId: string }) {
  const jobQuery = useIngestionJob(jobId, policyId);
  const retryMutation = useRetryIngestionJobMutation(policyId);

  if (jobQuery.isPending) {
    return (
      <div role="status" aria-busy="true" className="space-y-2">
        <span className="sr-only">Loading ingestion status</span>
        <Skeleton className="h-6 w-1/3" />
        <Skeleton className="h-20 w-full" />
      </div>
    );
  }

  if (jobQuery.isError) {
    return (
      <ErrorState
        title="Could not load ingestion status"
        message={getApiErrorMessage(jobQuery.error)}
        action={
          <Button variant="secondary" onClick={() => void jobQuery.refetch()}>
            Try again
          </Button>
        }
      />
    );
  }

  const job = jobQuery.data;
  const active = isActiveIngestionStatus(job.status);

  return (
    <div aria-label="Ingestion status">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Badge tone={jobStatusTone[job.status]}>{formatEnumLabel(job.status)}</Badge>
          {active && (
            <span className="flex items-center gap-1 text-xs text-slate-500">
              <Spinner className="h-3 w-3" /> Updating automatically
            </span>
          )}
        </div>
        {job.status === 'FAILED' && (
          <Button variant="secondary" isLoading={retryMutation.isPending} onClick={() => retryMutation.mutate(job.id)}>
            Retry ingestion
          </Button>
        )}
      </div>
      {job.status === 'FAILED' && job.errorMessage && (
        <div className="mt-3">
          <FormAlert>{job.errorMessage}</FormAlert>
        </div>
      )}
      {job.status === 'PENDING' && job.attempts > 0 && job.errorMessage && (
        <p className="mt-3 text-xs text-amber-700">Previous attempt failed: {job.errorMessage}. It will be retried automatically.</p>
      )}
      {retryMutation.isError && (
        <div className="mt-3">
          <FormAlert>{getApiErrorMessage(retryMutation.error)}</FormAlert>
        </div>
      )}
      <JobFacts job={job} />
    </div>
  );
}
