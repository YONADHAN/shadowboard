import { Link } from 'react-router-dom';
import { FormAlert } from '../../../components/common/form-alert';
import { useCreateAnalysisMutation } from '../../../hooks/use-analysis';
import { getApiErrorMessage } from '../../../lib/utils';
import { PATHS, analysisDetailPath } from '../../../routes/paths';
import { AnalysisResult } from '../components/analysis-result';
import { ViolationForm } from '../components/violation-form';

export function AnalysisPage() {
  const createMutation = useCreateAnalysisMutation();
  const analysis = createMutation.data;

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">New analysis</h1>
          <p className="mt-1 text-sm text-slate-600">
            Describe an incident or ask a policy question. The result cites only the published policy text it found.
          </p>
        </div>
        <Link to={PATHS.analysisHistory} className="text-sm font-medium text-slate-700 hover:underline">
          View history
        </Link>
      </div>

      <ViolationForm
        isPending={createMutation.isPending}
        onSubmit={(query) => {
          if (!createMutation.isPending) {
            createMutation.mutate({ query });
          }
        }}
      />

      {createMutation.isPending && (
        <p role="status" className="text-sm text-slate-600">
          Searching policies and preparing the analysis. This can take up to a minute.
        </p>
      )}

      {createMutation.isError && <FormAlert>{getApiErrorMessage(createMutation.error)}</FormAlert>}

      {analysis && !createMutation.isPending && (
        <div className="space-y-2">
          <AnalysisResult analysis={analysis} />
          <Link to={analysisDetailPath(analysis.id)} className="text-sm font-medium text-slate-700 hover:underline">
            Open saved analysis
          </Link>
        </div>
      )}
    </section>
  );
}
