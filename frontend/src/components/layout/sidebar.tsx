import { NavLink } from 'react-router-dom';
import { useAuth } from '../../hooks/use-auth';
import { cn } from '../../lib/utils';
import { PATHS } from '../../routes/paths';

function linkClass({ isActive }: { isActive: boolean }) {
  return cn(
    'block rounded-md px-3 py-2 text-sm font-medium',
    isActive ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100',
  );
}

export function Sidebar() {
  const { user } = useAuth();
  return (
    <nav className="w-56 shrink-0 space-y-1 border-r border-slate-200 bg-white p-4" aria-label="Main">
      <NavLink to={PATHS.dashboard} className={linkClass}>
        Dashboard
      </NavLink>
      <NavLink to={PATHS.analysis} end className={linkClass}>
        New analysis
      </NavLink>
      <NavLink to={PATHS.analysisHistory} className={linkClass}>
        Analysis history
      </NavLink>
      {user?.role === 'ADMIN' && (
        <>
          <NavLink to={PATHS.admin} end className={linkClass}>
            Admin
          </NavLink>
          <NavLink to={PATHS.adminPolicies} className={linkClass}>
            Policies
          </NavLink>
          <NavLink to={PATHS.adminRetrieval} className={linkClass}>
            Retrieval test
          </NavLink>
        </>
      )}
    </nav>
  );
}
