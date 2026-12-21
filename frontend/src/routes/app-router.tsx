import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom';
import { ProtectedLayout } from '../components/layout/protected-layout';
import { LoginPage } from '../features/auth/pages/login-page';
import { RegisterPage } from '../features/auth/pages/register-page';
import { VerifyEmailPage } from '../features/auth/pages/verify-email-page';
import { AdminDashboard } from '../features/dashboard/pages/admin-dashboard';
import { UserDashboard } from '../features/dashboard/pages/user-dashboard';
import { PATHS } from './paths';
import { PublicOnlyRoute } from './public-routes';
import { RoleGuard } from './role-guard';

const router = createBrowserRouter([
  {
    element: <PublicOnlyRoute />,
    children: [
      { path: PATHS.login, element: <LoginPage /> },
      { path: PATHS.register, element: <RegisterPage /> },
    ],
  },
  { path: PATHS.verifyEmail, element: <VerifyEmailPage /> },
  {
    element: <ProtectedLayout />,
    children: [
      { path: PATHS.root, element: <Navigate to={PATHS.dashboard} replace /> },
      { path: PATHS.dashboard, element: <UserDashboard /> },
      {
        path: PATHS.admin,
        element: (
          <RoleGuard allowedRoles={['ADMIN']}>
            <AdminDashboard />
          </RoleGuard>
        ),
      },
    ],
  },
  { path: '*', element: <Navigate to={PATHS.root} replace /> },
]);

export function AppRouter() {
  return <RouterProvider router={router} />;
}
