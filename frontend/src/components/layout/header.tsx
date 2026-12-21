import { useNavigate } from 'react-router-dom';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { useAuth, useLogoutAllMutation, useLogoutMutation } from '../../hooks/use-auth';
import { PATHS } from '../../routes/paths';

export function Header() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const logoutMutation = useLogoutMutation();
  const logoutAllMutation = useLogoutAllMutation();

  const goToLogin = () => navigate(PATHS.login, { replace: true });

  return (
    <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-3">
      <span className="text-base font-semibold tracking-tight text-slate-900">ShadowBoard</span>
      {user && (
        <div className="flex items-center gap-3">
          <div className="text-right">
            <p className="text-sm font-medium text-slate-900">{user.name}</p>
            <p className="text-xs text-slate-500">{user.email}</p>
          </div>
          <Badge tone={user.role === 'ADMIN' ? 'info' : 'neutral'}>{user.role}</Badge>
          <Button
            variant="ghost"
            isLoading={logoutAllMutation.isPending}
            onClick={() => logoutAllMutation.mutate(undefined, { onSettled: goToLogin })}
          >
            Sign out everywhere
          </Button>
          <Button
            variant="secondary"
            isLoading={logoutMutation.isPending}
            onClick={() => logoutMutation.mutate(undefined, { onSettled: goToLogin })}
          >
            Sign out
          </Button>
        </div>
      )}
    </header>
  );
}
