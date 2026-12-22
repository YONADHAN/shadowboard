import { createBrowserRouter, Navigate, Outlet, RouterProvider } from 'react-router-dom';
import { ProtectedLayout } from '../components/layout/protected-layout';
import { AnalysisDetailPage } from '../features/analysis/pages/analysis-detail-page';
import { AnalysisHistoryPage } from '../features/analysis/pages/analysis-history-page';
import { AnalysisPage } from '../features/analysis/pages/analysis-page';
import { LoginPage } from '../features/auth/pages/login-page';
import { RegisterPage } from '../features/auth/pages/register-page';
import { VerifyEmailPage } from '../features/auth/pages/verify-email-page';
import { AdminDashboard } from '../features/dashboard/pages/admin-dashboard';
import { UserDashboard } from '../features/dashboard/pages/user-dashboard';
import { PoliciesPage } from '../features/policies/pages/policies-page';
import { PolicyDetailsPage } from '../features/policies/pages/policy-details-page';
import { PolicyVersionPage } from '../features/policies/pages/policy-version-page';
import { RetrievalTestPage } from '../features/retrieval/pages/retrieval-test-page';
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
      { path: PATHS.analysis, element: <AnalysisPage /> },
      { path: PATHS.analysisHistory, element: <AnalysisHistoryPage /> },
      { path: PATHS.analysisDetail, element: <AnalysisDetailPage /> },
      {
        element: (
          <RoleGuard allowedRoles={['ADMIN']}>
            <Outlet />
          </RoleGuard>
        ),
        children: [
          { path: PATHS.admin, element: <AdminDashboard /> },
          { path: PATHS.adminPolicies, element: <PoliciesPage /> },
          { path: PATHS.adminPolicyDetails, element: <PolicyDetailsPage /> },
          { path: PATHS.adminPolicyVersion, element: <PolicyVersionPage /> },
          { path: PATHS.adminRetrieval, element: <RetrievalTestPage /> },
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to={PATHS.root} replace /> },
]);

export function AppRouter() {
  return <RouterProvider router={router} />;
}
