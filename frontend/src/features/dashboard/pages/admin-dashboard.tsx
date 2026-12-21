import { useQuery } from '@tanstack/react-query';
import { ErrorState } from '../../../components/common/error-state';
import { Spinner } from '../../../components/ui/spinner';
import { getApiErrorMessage } from '../../../lib/utils';
import { getAdminOverview } from '../../../services/system.service';

const STAT_LABELS = [
  ['total', 'Total users'],
  ['verified', 'Verified'],
  ['active', 'Active'],
  ['admins', 'Admins'],
] as const;

export function AdminDashboard() {
  const overviewQuery = useQuery({ queryKey: ['system', 'admin-overview'], queryFn: getAdminOverview });

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold text-slate-900">Administration</h1>
      {overviewQuery.isPending && (
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <Spinner /> Loading overview…
        </div>
      )}
      {overviewQuery.isError && <ErrorState message={getApiErrorMessage(overviewQuery.error)} />}
      {overviewQuery.isSuccess && (
        <div className="grid max-w-3xl grid-cols-2 gap-4 md:grid-cols-4">
          {STAT_LABELS.map(([key, label]) => (
            <div key={key} className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
              <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">{overviewQuery.data.users[key]}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
