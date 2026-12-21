import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { PageLoader } from '../components/common/page-loader';
import type { UserRole } from '../contracts/auth/auth.contract';
import { useAuth } from '../hooks/use-auth';
import { homePathForRole, PATHS } from './paths';

export function RoleGuard({ allowedRoles, children }: { allowedRoles?: UserRole[]; children: ReactNode }) {
  const { user, isInitializing } = useAuth();
  const location = useLocation();

  if (isInitializing) {
    return <PageLoader label="Restoring your session…" />;
  }

  if (!user) {
    return <Navigate to={PATHS.login} replace state={{ from: `${location.pathname}${location.search}` }} />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={homePathForRole(user.role)} replace />;
  }

  return <>{children}</>;
}
