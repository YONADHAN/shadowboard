import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Spinner } from '../../../components/ui/spinner';
import { AUTH_ERROR_CODES } from '../../../contracts/auth/auth.contract';
import { useVerifyEmailMutation } from '../../../hooks/use-auth';
import { getApiError, getApiErrorMessage } from '../../../lib/utils';
import { PATHS } from '../../../routes/paths';
import { FormAlert } from '../../../components/common/form-alert';

export function EmailVerificationForm({ token, onRequestCode }: { token: string; onRequestCode: () => void }) {
  const verifyMutation = useVerifyEmailMutation();
  const submittedToken = useRef<string | null>(null);
  const { mutate } = verifyMutation;

  useEffect(() => {
    if (submittedToken.current === token) {
      return;
    }
    submittedToken.current = token;
    mutate({ token });
  }, [token, mutate]);

  if (verifyMutation.isSuccess) {
    return (
      <div className="space-y-4">
        <FormAlert tone="success">{verifyMutation.data.message}</FormAlert>
        <Link
          to={PATHS.login}
          className="inline-flex w-full justify-center rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          Continue to sign in
        </Link>
      </div>
    );
  }

  if (verifyMutation.isError) {
    const code = getApiError(verifyMutation.error)?.code;
    const alreadyUsed = code === AUTH_ERROR_CODES.VERIFICATION_TOKEN_USED;
    return (
      <div className="space-y-4">
        <FormAlert tone={alreadyUsed ? 'info' : 'error'}>{getApiErrorMessage(verifyMutation.error)}</FormAlert>
        {alreadyUsed ? (
          <Link to={PATHS.login} className="text-sm font-medium text-slate-900 underline">
            Go to sign in
          </Link>
        ) : (
          <button type="button" onClick={onRequestCode} className="text-sm font-medium text-slate-900 underline">
            Verify with a code or request a new email
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3 text-sm text-slate-600">
      <Spinner />
      Verifying your email address…
    </div>
  );
}
