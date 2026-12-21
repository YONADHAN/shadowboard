import { Outlet, Navigate } from 'react-router-dom';
import { PageLoader } from '../components/common/page-loader';
import { useAuth } from '../hooks/use-auth';
import { homePathForRole } from './paths';

export function PublicOnlyRoute() {
  const { user, isInitializing } = useAuth();

  if (isInitializing) {
    return <PageLoader />;
  }

  if (user) {
    return <Navigate to={homePathForRole(user.role)} replace />;
  }

  return <Outlet />;
}
