import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { AUTH_ERROR_CODES, type AuthUser } from '../../../contracts/auth/auth.contract';
import { useLoginMutation } from '../../../hooks/use-auth';
import { getApiError, getApiErrorMessage } from '../../../lib/utils';
import { PATHS } from '../../../routes/paths';
import { FormAlert } from '../../../components/common/form-alert';

export function LoginForm({ onSuccess }: { onSuccess: (user: AuthUser) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const loginMutation = useLoginMutation();

  const apiError = getApiError(loginMutation.error);
  const needsVerification = apiError?.code === AUTH_ERROR_CODES.EMAIL_NOT_VERIFIED;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loginMutation.isPending) {
      return;
    }
    loginMutation.mutate(
      { email: email.trim(), password },
      {
        onSuccess: (user) => onSuccess(user),
        onError: () => setPassword(''),
      },
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {loginMutation.isError && (
        <FormAlert>
          {getApiErrorMessage(loginMutation.error)}
          {needsVerification && (
            <>
              {' '}
              <Link
                to={`${PATHS.verifyEmail}?email=${encodeURIComponent(email.trim())}`}
                className="font-medium underline"
              >
                Verify your email
              </Link>
            </>
          )}
        </FormAlert>
      )}
      <Input
        label="Email"
        type="email"
        name="email"
        autoComplete="email"
        required
        value={email}
        onChange={(event) => setEmail(event.target.value)}
      />
      <Input
        label="Password"
        type="password"
        name="password"
        autoComplete="current-password"
        required
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      <Button type="submit" fullWidth isLoading={loginMutation.isPending} disabled={!email || !password}>
        Sign in
      </Button>
    </form>
  );
}
