import { Link } from 'react-router-dom';
import { Button } from '../../../components/ui/button';
import { Skeleton } from '../../../components/ui/skeleton';
import type { PaginationMeta, Policy } from '../../../contracts/policy/policy.contract';
import { formatDate } from '../../../lib/utils';
import { policyDetailsPath } from '../../../routes/paths';
import { formatCategory } from '../policy-format';
import { PolicyStatusBadge } from './policy-status-badge';

const HEADERS = ['Title', 'Category', 'Status', 'Current version', 'Created'];

export function PolicyTable({ policies }: { policies: Policy[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <table className="min-w-full divide-y divide-slate-200 text-sm">
        <thead className="bg-slate-50">
          <tr>
            {HEADERS.map((header) => (
              <th key={header} scope="col" className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {policies.map((policy) => (
            <tr key={policy.id} className="hover:bg-slate-50">
              <td className="px-4 py-3">
                <Link to={policyDetailsPath(policy.id)} className="font-medium text-slate-900 hover:underline">
                  {policy.title}
                </Link>
              </td>
              <td className="px-4 py-3 text-slate-700">{formatCategory(policy.category)}</td>
              <td className="px-4 py-3">
                <PolicyStatusBadge status={policy.status} />
              </td>
              <td className="px-4 py-3 text-slate-700">
                {policy.currentVersion ? `v${policy.currentVersion.versionNumber}` : <span className="text-slate-400">None published</span>}
              </td>
              <td className="px-4 py-3 whitespace-nowrap text-slate-700">{formatDate(policy.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function PolicyTableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div role="status" aria-busy="true" className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
      <span className="sr-only">Loading policies</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex gap-4">
          <Skeleton className="h-5 flex-[3]" />
          <Skeleton className="h-5 flex-1" />
          <Skeleton className="h-5 flex-1" />
          <Skeleton className="h-5 flex-1" />
          <Skeleton className="h-5 flex-1" />
        </div>
      ))}
    </div>
  );
}

export function PolicyPagination({
  pagination,
  onPageChange,
  isFetching = false,
}: {
  pagination: PaginationMeta;
  onPageChange: (page: number) => void;
  isFetching?: boolean;
}) {
  const start = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const end = Math.min(pagination.page * pagination.limit, pagination.total);

  return (
    <nav className="flex items-center justify-between" aria-label="Pagination">
      <p className="text-sm text-slate-600">
        Showing {start}–{end} of {pagination.total}
      </p>
      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          disabled={!pagination.hasPreviousPage || isFetching}
          onClick={() => onPageChange(pagination.page - 1)}
        >
          Previous
        </Button>
        <span className="text-sm text-slate-600">
          Page {pagination.page} of {pagination.totalPages}
        </span>
        <Button variant="secondary" disabled={!pagination.hasNextPage || isFetching} onClick={() => onPageChange(pagination.page + 1)}>
          Next
        </Button>
      </div>
    </nav>
  );
}
