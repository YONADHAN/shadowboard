import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { useResendVerificationMutation, useVerifyOtpMutation } from '../../../hooks/use-auth';
import { getApiErrorMessage } from '../../../lib/utils';
import { PATHS } from '../../../routes/paths';
import { FormAlert } from '../../../components/common/form-alert';

const OTP_LENGTH = 6;
const RESEND_COOLDOWN_SECONDS = 60;

export function OtpVerificationForm({ initialEmail = '' }: { initialEmail?: string }) {
  const [email, setEmail] = useState(initialEmail);
  const [otp, setOtp] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const verifyMutation = useVerifyOtpMutation();
  const resendMutation = useResendVerificationMutation();

  useEffect(() => {
    if (cooldown <= 0) {
      return;
    }
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (verifyMutation.isPending || otp.length !== OTP_LENGTH) {
      return;
    }
    verifyMutation.mutate({ email: email.trim(), otp }, { onError: () => setOtp('') });
  }

  function handleResend() {
    if (!email.trim() || cooldown > 0 || resendMutation.isPending) {
      return;
    }
    resendMutation.mutate({ email: email.trim() }, { onSuccess: () => setCooldown(RESEND_COOLDOWN_SECONDS) });
  }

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

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {verifyMutation.isError && <FormAlert>{getApiErrorMessage(verifyMutation.error)}</FormAlert>}
      {resendMutation.isSuccess && !verifyMutation.isError && <FormAlert tone="info">{resendMutation.data.message}</FormAlert>}
      {resendMutation.isError && <FormAlert>{getApiErrorMessage(resendMutation.error)}</FormAlert>}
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
        label="Verification code"
        name="otp"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={OTP_LENGTH}
        required
        className="tracking-[0.5em] text-center text-lg"
        value={otp}
        onChange={(event) => setOtp(event.target.value.replace(/\D/g, '').slice(0, OTP_LENGTH))}
      />
      <Button type="submit" fullWidth isLoading={verifyMutation.isPending} disabled={!email.trim() || otp.length !== OTP_LENGTH}>
        Verify email
      </Button>
      <Button
        variant="ghost"
        fullWidth
        onClick={handleResend}
        isLoading={resendMutation.isPending}
        disabled={!email.trim() || cooldown > 0}
      >
        {cooldown > 0 ? `Resend email in ${cooldown}s` : 'Resend verification email'}
      </Button>
    </form>
  );
}
