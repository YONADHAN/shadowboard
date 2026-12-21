import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ErrorState } from '../../../components/common/error-state';
import { FormAlert } from '../../../components/common/form-alert';
import { Button } from '../../../components/ui/button';
import { Modal } from '../../../components/ui/modal';
import { Skeleton } from '../../../components/ui/skeleton';
import { POLICY_ERROR_CODES, type PolicyVersion } from '../../../contracts/policy/policy.contract';
import { usePolicy, usePolicyVersions } from '../../../hooks/use-policies';
import { formatDateTime, getApiError, getApiErrorMessage } from '../../../lib/utils';
import { PATHS } from '../../../routes/paths';
import { IngestionStatusBadge, PolicyStatusBadge } from '../components/policy-status-badge';
import { PolicyUpload } from '../components/policy-upload';
import { PolicyVersionList } from '../components/policy-version-list';
import { formatCategory } from '../policy-format';

function BackLink() {
  return (
    <Link to={PATHS.adminPolicies} className="text-sm font-medium text-slate-600 hover:text-slate-900">
      ← Back to policies
    </Link>
  );
}

export function PolicyDetailsPage() {
  const { policyId } = useParams<{ policyId: string }>();
  const policyQuery = usePolicy(policyId);
  const versionsQuery = usePolicyVersions(policyId);
  const [isVersionOpen, setIsVersionOpen] = useState(false);
  const [createdVersion, setCreatedVersion] = useState<PolicyVersion | null>(null);

  if (policyQuery.isPending) {
    return (
      <section className="space-y-4" role="status" aria-busy="true">
        <span className="sr-only">Loading policy</span>
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-40 w-full" />
      </section>
    );
  }

  if (policyQuery.isError) {
    const notFound = getApiError(policyQuery.error)?.code === POLICY_ERROR_CODES.POLICY_NOT_FOUND;
    return (
      <section className="space-y-4">
        <BackLink />
        <ErrorState
          title={notFound ? 'Policy not found' : 'Could not load policy'}
          message={notFound ? 'This policy does not exist or was removed.' : getApiErrorMessage(policyQuery.error)}
          action={
            notFound ? undefined : (
              <Button variant="secondary" onClick={() => void policyQuery.refetch()}>
                Try again
              </Button>
            )
          }
        />
      </section>
    );
  }

  const policy = policyQuery.data;
  const current = policy.currentVersion;

  function handleVersionCreated(version: PolicyVersion) {
    setIsVersionOpen(false);
    setCreatedVersion(version);
  }

  return (
    <section className="space-y-6">
      <BackLink />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold text-slate-900">{policy.title}</h1>
            <PolicyStatusBadge status={policy.status} />
          </div>
          <p className="mt-1 text-sm text-slate-600">{formatCategory(policy.category)}</p>
        </div>
        <Button onClick={() => setIsVersionOpen(true)}>Add new version</Button>
      </div>

      {createdVersion && (
        <FormAlert tone="success">
          Version {createdVersion.versionNumber} created with status {createdVersion.ingestionStatus}. It is not published or
          searchable until ingestion completes.
        </FormAlert>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="rounded-lg border border-slate-200 bg-white p-6">
            <h2 className="text-sm font-semibold text-slate-900">Description</h2>
            <p className="mt-2 whitespace-pre-line text-sm text-slate-700">{policy.description ?? 'No description provided.'}</p>
          </div>

          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Version history</h2>
            {versionsQuery.isPending ? (
              <div role="status" aria-busy="true" className="space-y-2">
                <span className="sr-only">Loading versions</span>
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : versionsQuery.isError ? (
              <ErrorState
                title="Could not load versions"
                message={getApiErrorMessage(versionsQuery.error)}
                action={
                  <Button variant="secondary" onClick={() => void versionsQuery.refetch()}>
                    Try again
                  </Button>
                }
              />
            ) : (
              <PolicyVersionList versions={versionsQuery.data} currentVersionId={current?.id ?? null} />
            )}
          </div>
        </div>

        <aside className="space-y-6">
          <div className="rounded-lg border border-slate-200 bg-white p-6">
            <h2 className="text-sm font-semibold text-slate-900">Current published version</h2>
            {current ? (
              <div className="mt-3 space-y-2 text-sm">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-slate-900">Version {current.versionNumber}</span>
                  <IngestionStatusBadge status={current.ingestionStatus} />
                </div>
                <p className="text-slate-600">{current.originalFilename ?? 'No filename'}</p>
                <p className="text-xs text-slate-500">Created {formatDateTime(current.createdAt)}</p>
              </div>
            ) : (
              <p className="mt-3 text-sm text-slate-600">
                No published version yet. A version becomes current only after its ingestion finishes successfully.
              </p>
            )}
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-6">
            <h2 className="text-sm font-semibold text-slate-900">Details</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Created by</dt>
                <dd className="text-right text-slate-900">{policy.createdBy.name ?? 'Unknown'}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Created</dt>
                <dd className="text-right text-slate-900">{formatDateTime(policy.createdAt)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Last updated</dt>
                <dd className="text-right text-slate-900">{formatDateTime(policy.updatedAt)}</dd>
              </div>
            </dl>
          </div>
        </aside>
      </div>

      <Modal
        open={isVersionOpen}
        title="Add new version"
        description={`This will create version ${(versionsQuery.data?.[0]?.versionNumber ?? 0) + 1} with status PENDING.`}
        onClose={() => setIsVersionOpen(false)}
      >
        <PolicyUpload policyId={policy.id} onSuccess={handleVersionCreated} onCancel={() => setIsVersionOpen(false)} />
      </Modal>
    </section>
  );
}
