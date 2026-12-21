import { Link, useNavigate } from 'react-router-dom';
import { PATHS } from '../../../routes/paths';
import { AuthShell } from '../components/auth-shell';
import { RegisterForm } from '../components/register-form';

export function RegisterPage() {
  const navigate = useNavigate();

  function handleSuccess(email: string) {
    navigate(`${PATHS.verifyEmail}?email=${encodeURIComponent(email)}`, { replace: true, state: { registered: true } });
  }

  return (
    <AuthShell
      title="Create your account"
      subtitle="You'll need to verify your email before signing in."
      footer={
        <>
          Already have an account?{' '}
          <Link to={PATHS.login} className="font-medium text-slate-900 underline">
            Sign in
          </Link>
        </>
      }
    >
      <RegisterForm onSuccess={handleSuccess} />
    </AuthShell>
  );
}
