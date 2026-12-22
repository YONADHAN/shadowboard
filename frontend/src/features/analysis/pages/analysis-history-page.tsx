import { useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../../components/common/empty-state';
import { ErrorState } from '../../../components/common/error-state';
import { Button } from '../../../components/ui/button';
import { Select } from '../../../components/ui/select';
import { Skeleton } from '../../../components/ui/skeleton';
import { ANALYSIS_LIMITS, ANALYSIS_STATUSES, type AnalysisStatus } from '../../../contracts/analysis/analysis.contract';
import { useAnalyses } from '../../../hooks/use-analysis';
import { formatDateTime, getApiErrorMessage } from '../../../lib/utils';
import { PATHS, analysisDetailPath } from '../../../routes/paths';
import { statusLabels } from '../analysis-format';
import { AnalysisStatusBadge, RiskIndicator } from '../components/risk-indicator';

const STATUS_OPTIONS = ANALYSIS_STATUSES.map((status) => ({ value: status, label: statusLabels[status] }));

export function AnalysisHistoryPage() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<AnalysisStatus | ''>('');
  const analysesQuery = useAnalyses({ page, limit: ANALYSIS_LIMITS.DEFAULT_PAGE_SIZE, status });
  const data = analysesQuery.data;

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Analysis history</h1>
          <p className="mt-1 text-sm text-slate-600">Your previous analyses, newest first.</p>
        </div>
        <div className="flex items-end gap-4">
          <div className="w-64">
            <Select
              label="Status"
              name="status"
              placeholder="All statuses"
              options={STATUS_OPTIONS}
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as AnalysisStatus | '');
                setPage(1);
              }}
            />
          </div>
          <Link to={PATHS.analysis} className="pb-2 text-sm font-medium text-slate-700 hover:underline">
            New analysis
          </Link>
        </div>
      </div>

      {analysesQuery.isPending && (
        <div className="space-y-3" aria-label="Loading analyses">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      )}

      {analysesQuery.isError && <ErrorState message={getApiErrorMessage(analysesQuery.error)} />}

      {data && data.items.length === 0 && (
        <EmptyState
          title="No analyses yet"
          message={status ? 'No analyses match this status.' : 'Submit an incident description to create your first analysis.'}
        />
      )}

      {data && data.items.length > 0 && (
        <>
          <ul className="space-y-3" aria-label="Analyses">
            {data.items.map((item) => (
              <li key={item.id}>
                <Link to={analysisDetailPath(item.id)} className="block rounded-lg border border-slate-200 bg-white p-4 hover:border-slate-400">
                  <div className="flex flex-wrap items-center gap-2">
                    <AnalysisStatusBadge status={item.status} />
                    <RiskIndicator riskLevel={item.riskLevel} />
                    {item.violationCount > 0 && (
                      <span className="text-xs text-slate-600">
                        {item.violationCount} cited clause{item.violationCount === 1 ? '' : 's'}
                      </span>
                    )}
                    <span className="ml-auto text-xs text-slate-500">{formatDateTime(item.createdAt)}</span>
                  </div>
                  <p className="mt-2 text-sm font-medium text-slate-900">{item.queryPreview}</p>
                  <p className="mt-1 line-clamp-2 text-sm text-slate-600">{item.summary}</p>
                </Link>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between text-sm text-slate-600">
            <span>
              Page {data.pagination.page} of {data.pagination.totalPages} · {data.pagination.total} total
            </span>
            <div className="flex gap-2">
              <Button variant="secondary" disabled={!data.pagination.hasPreviousPage || analysesQuery.isFetching} onClick={() => setPage(page - 1)}>
                Previous
              </Button>
              <Button variant="secondary" disabled={!data.pagination.hasNextPage || analysesQuery.isFetching} onClick={() => setPage(page + 1)}>
                Next
              </Button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
