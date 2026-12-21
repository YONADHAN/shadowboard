import { Outlet } from 'react-router-dom';
import { RoleGuard } from '../../routes/role-guard';
import { AppLayout } from './app-layout';

export function ProtectedLayout() {
  return (
    <RoleGuard>
      <AppLayout>
        <Outlet />
      </AppLayout>
    </RoleGuard>
  );
}
