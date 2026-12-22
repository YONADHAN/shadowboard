import { Link, useParams } from 'react-router-dom';
import { ErrorState } from '../../../components/common/error-state';
import { Skeleton } from '../../../components/ui/skeleton';
import { useAnalysis } from '../../../hooks/use-analysis';
import { getApiErrorMessage, getHttpStatus } from '../../../lib/utils';
import { PATHS } from '../../../routes/paths';
import { AnalysisResult } from '../components/analysis-result';

export function AnalysisDetailPage() {
  const { analysisId } = useParams<{ analysisId: string }>();
  const analysisQuery = useAnalysis(analysisId);

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-semibold text-slate-900">Analysis</h1>
        <Link to={PATHS.analysisHistory} className="text-sm font-medium text-slate-700 hover:underline">
          Back to history
        </Link>
      </div>

      {analysisQuery.isPending && (
        <div className="space-y-3" aria-label="Loading analysis">
          <Skeleton className="h-8 w-1/3" />
          <Skeleton className="h-40 w-full" />
        </div>
      )}

      {analysisQuery.isError && (
        <ErrorState
          title={getHttpStatus(analysisQuery.error) === 404 ? 'Analysis not found' : undefined}
          message={
            getHttpStatus(analysisQuery.error) === 404
              ? 'This analysis does not exist or belongs to another account.'
              : getApiErrorMessage(analysisQuery.error)
          }
        />
      )}

      {analysisQuery.data && <AnalysisResult analysis={analysisQuery.data} />}
    </section>
  );
}
