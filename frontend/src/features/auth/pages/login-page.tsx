import { Link, useLocation, useNavigate } from 'react-router-dom';
import type { AuthUser } from '../../../contracts/auth/auth.contract';
import { homePathForRole, PATHS } from '../../../routes/paths';
import { AuthShell } from '../components/auth-shell';
import { LoginForm } from '../components/login-form';

interface LoginLocationState {
  from?: string;
}

function isSafeRedirect(path: string | undefined): path is string {
  return typeof path === 'string' && path.startsWith('/') && !path.startsWith('//');
}

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as LoginLocationState | null)?.from;

  function handleSuccess(user: AuthUser) {
    const target = isSafeRedirect(from) && !(from.startsWith(PATHS.admin) && user.role !== 'ADMIN') ? from : homePathForRole(user.role);
    navigate(target, { replace: true });
  }

  return (
    <AuthShell
      title="Sign in"
      subtitle="Welcome back to ShadowBoard."
      footer={
        <>
          Don&apos;t have an account?{' '}
          <Link to={PATHS.register} className="font-medium text-slate-900 underline">
            Create one
          </Link>
        </>
      }
    >
      <LoginForm onSuccess={handleSuccess} />
    </AuthShell>
  );
}
