import { Badge } from '../../../components/ui/badge';
import { useAuth } from '../../../hooks/use-auth';

export function UserDashboard() {
  const { user } = useAuth();
  if (!user) {
    return null;
  }
  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold text-slate-900">Welcome, {user.name}</h1>
      <div className="max-w-lg rounded-lg border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-semibold text-slate-900">Account</h2>
        <dl className="mt-4 grid grid-cols-3 gap-y-3 text-sm">
          <dt className="text-slate-500">Email</dt>
          <dd className="col-span-2 text-slate-900">{user.email}</dd>
          <dt className="text-slate-500">Role</dt>
          <dd className="col-span-2">
            <Badge tone={user.role === 'ADMIN' ? 'info' : 'neutral'}>{user.role}</Badge>
          </dd>
          <dt className="text-slate-500">Email status</dt>
          <dd className="col-span-2">
            <Badge tone={user.isEmailVerified ? 'success' : 'neutral'}>{user.isEmailVerified ? 'Verified' : 'Unverified'}</Badge>
          </dd>
        </dl>
      </div>
    </section>
  );
}
