import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ErrorState } from '../../../components/common/error-state';
import { Button } from '../../../components/ui/button';
import { Skeleton } from '../../../components/ui/skeleton';
import { CHUNK_PAGE_SIZE, POLICY_ERROR_CODES, type PolicyVersionDetails } from '../../../contracts/policy/policy.contract';
import { usePolicyVersion, usePolicyVersionChunks } from '../../../hooks/use-policies';
import { formatDateTime, getApiError, getApiErrorMessage } from '../../../lib/utils';
import { policyDetailsPath } from '../../../routes/paths';
import { ChunkList } from '../components/chunk-list';
import { IngestionStatusPanel } from '../components/ingestion-status-panel';
import { IngestionStatusBadge } from '../components/policy-status-badge';
import { PolicyPagination } from '../components/policy-table';

function VersionChunks({ policyId, version }: { policyId: string; version: PolicyVersionDetails }) {
  const [page, setPage] = useState(1);
  const chunksQuery = usePolicyVersionChunks(policyId, version.id, page, CHUNK_PAGE_SIZE, version.ingestionStatus === 'READY');

  if (version.ingestionStatus !== 'READY') {
    return <p className="text-sm text-slate-600">Chunks are available once this version has been processed successfully.</p>;
  }
  if (chunksQuery.isPending) {
    return (
      <div role="status" aria-busy="true" className="space-y-2">
        <span className="sr-only">Loading chunks</span>
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
      </div>
    );
  }
  if (chunksQuery.isError) {
    return (
      <ErrorState
        title="Could not load chunks"
        message={getApiErrorMessage(chunksQuery.error)}
        action={
          <Button variant="secondary" onClick={() => void chunksQuery.refetch()}>
            Try again
          </Button>
        }
      />
    );
  }
  return (
    <div className="space-y-4">
      <ChunkList chunks={chunksQuery.data.items} />
      {chunksQuery.data.pagination.total > 0 && (
        <PolicyPagination pagination={chunksQuery.data.pagination} onPageChange={setPage} isFetching={chunksQuery.isFetching} />
      )}
    </div>
  );
}

export function PolicyVersionPage() {
  const { policyId = '', versionId = '' } = useParams<{ policyId: string; versionId: string }>();
  const versionQuery = usePolicyVersion(policyId, versionId);
  const backLink = (
    <Link to={policyDetailsPath(policyId)} className="text-sm font-medium text-slate-600 hover:text-slate-900">
      ← Back to policy
    </Link>
  );

  if (versionQuery.isPending) {
    return (
      <section className="space-y-4" role="status" aria-busy="true">
        <span className="sr-only">Loading version</span>
        <Skeleton className="h-8 w-1/3" />
        <Skeleton className="h-32 w-full" />
      </section>
    );
  }

  if (versionQuery.isError) {
    const code = getApiError(versionQuery.error)?.code;
    const notFound = code === POLICY_ERROR_CODES.POLICY_VERSION_NOT_FOUND || code === POLICY_ERROR_CODES.POLICY_NOT_FOUND;
    return (
      <section className="space-y-4">
        {backLink}
        <ErrorState
          title={notFound ? 'Version not found' : 'Could not load version'}
          message={notFound ? 'This version does not exist or its policy was removed.' : getApiErrorMessage(versionQuery.error)}
          action={
            notFound ? undefined : (
              <Button variant="secondary" onClick={() => void versionQuery.refetch()}>
                Try again
              </Button>
            )
          }
        />
      </section>
    );
  }

  const version = versionQuery.data;

  return (
    <section className="space-y-6">
      {backLink}
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold text-slate-900">Version {version.versionNumber}</h1>
        <IngestionStatusBadge status={version.ingestionStatus} />
        {version.isCurrent && <span className="text-sm font-semibold text-emerald-700">Current</span>}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          <h2 className="text-sm font-semibold text-slate-900">Chunks</h2>
          <VersionChunks policyId={policyId} version={version} />
        </div>

        <aside className="space-y-6">
          <div className="rounded-lg border border-slate-200 bg-white p-6">
            <h2 className="text-sm font-semibold text-slate-900">Ingestion</h2>
            <div className="mt-3">
              {version.latestJob ? (
                <IngestionStatusPanel jobId={version.latestJob.id} policyId={policyId} />
              ) : (
                <p className="text-sm text-slate-600">This version was recorded without a document, so it has no ingestion job.</p>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-6">
            <h2 className="text-sm font-semibold text-slate-900">Document</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">File</dt>
                <dd className="truncate text-right text-slate-900">{version.originalFilename ?? 'No file'}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Pages</dt>
                <dd className="text-right text-slate-900">{version.pageCount}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Chunks</dt>
                <dd className="text-right text-slate-900">{version.chunkCount}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Uploaded</dt>
                <dd className="text-right text-slate-900">{formatDateTime(version.createdAt)}</dd>
              </div>
              {version.fileHash && (
                <div className="space-y-1">
                  <dt className="text-slate-500">SHA-256</dt>
                  <dd className="break-all font-mono text-xs text-slate-700">{version.fileHash}</dd>
                </div>
              )}
            </dl>
          </div>
        </aside>
      </div>
    </section>
  );
}
