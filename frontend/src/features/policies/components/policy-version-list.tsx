import { Link } from 'react-router-dom';
import { EmptyState } from '../../../components/common/empty-state';
import type { PolicyVersion } from '../../../contracts/policy/policy.contract';
import { formatDateTime } from '../../../lib/utils';
import { policyVersionPath } from '../../../routes/paths';
import { IngestionStatusBadge } from './policy-status-badge';

export function PolicyVersionList({ versions, currentVersionId }: { versions: PolicyVersion[]; currentVersionId: string | null }) {
  if (versions.length === 0) {
    return <EmptyState title="No versions yet" message="Upload a PDF to start the policy's history." />;
  }

  return (
    <ol className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white" aria-label="Version history">
      {versions.map((version) => {
        const isCurrent = version.id === currentVersionId;
        return (
          <li key={version.id} className="flex items-center justify-between gap-4 px-4 py-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900">
                <Link to={policyVersionPath(version.policyId, version.id)} className="hover:underline">
                  Version {version.versionNumber}
                </Link>
                {isCurrent && <span className="ml-2 text-xs font-semibold text-emerald-700">Current</span>}
              </p>
              <p className="truncate text-xs text-slate-500">
                {version.originalFilename ?? 'No filename'} · {formatDateTime(version.createdAt)}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {version.ingestionStatus !== 'READY' && <span className="text-xs text-slate-500">Not published</span>}
              <IngestionStatusBadge status={version.ingestionStatus} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}
