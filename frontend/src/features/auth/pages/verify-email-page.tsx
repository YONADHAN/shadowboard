import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { PATHS } from '../../../routes/paths';
import { FormAlert } from '../../../components/common/form-alert';
import { AuthShell } from '../components/auth-shell';
import { EmailVerificationForm } from '../components/email-verification-form';
import { OtpVerificationForm } from '../components/otp-verification-form';

export function VerifyEmailPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const [token, setToken] = useState<string | null>(() => searchParams.get('token'));
  const email = searchParams.get('email') ?? '';
  const justRegistered = Boolean((location.state as { registered?: boolean } | null)?.registered);

  useEffect(() => {
    if (searchParams.has('token')) {
      const next = new URLSearchParams(searchParams);
      next.delete('token');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  return (
    <AuthShell
      title="Verify your email"
      subtitle={token ? undefined : 'Enter the 6-digit code from the verification email we sent you.'}
      footer={
        <Link to={PATHS.login} className="font-medium text-slate-900 underline">
          Back to sign in
        </Link>
      }
    >
      {token ? (
        <EmailVerificationForm token={token} onRequestCode={() => setToken(null)} />
      ) : (
        <div className="space-y-4">
          {justRegistered && (
            <FormAlert tone="info">
              If this email can be registered, we sent a verification link and code to it. Check your inbox.
            </FormAlert>
          )}
          <OtpVerificationForm initialEmail={email} />
        </div>
      )}
    </AuthShell>
  );
}
