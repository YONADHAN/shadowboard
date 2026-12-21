import { useState, type FormEvent } from 'react';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import type { RegisterRequest } from '../../../contracts/auth/auth.contract';
import { useRegisterMutation } from '../../../hooks/use-auth';
import { getApiError, getApiErrorMessage } from '../../../lib/utils';
import { FormAlert } from '../../../components/common/form-alert';

type FieldErrors = Partial<Record<keyof RegisterRequest | 'confirmPassword', string>>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(values: RegisterRequest & { confirmPassword: string }): FieldErrors {
  const errors: FieldErrors = {};
  if (!values.name.trim()) {
    errors.name = 'Name is required';
  } else if (values.name.trim().length > 100) {
    errors.name = 'Name must be at most 100 characters';
  }
  if (!EMAIL_PATTERN.test(values.email.trim())) {
    errors.email = 'Enter a valid email address';
  }
  if (values.password.length < 12) {
    errors.password = 'Password must be at least 12 characters';
  } else if (values.password.length > 128) {
    errors.password = 'Password must be at most 128 characters';
  } else if (!/[a-z]/.test(values.password) || !/[A-Z]/.test(values.password) || !/[0-9]/.test(values.password)) {
    errors.password = 'Password must include uppercase, lowercase and a number';
  }
  if (values.confirmPassword !== values.password) {
    errors.confirmPassword = 'Passwords do not match';
  }
  return errors;
}

export function RegisterForm({ onSuccess }: { onSuccess: (email: string) => void }) {
  const [values, setValues] = useState({ name: '', email: '', password: '', confirmPassword: '' });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const registerMutation = useRegisterMutation();

  const serverFieldErrors: FieldErrors = {};
  for (const detail of getApiError(registerMutation.error)?.details ?? []) {
    if (detail.field === 'name' || detail.field === 'email' || detail.field === 'password') {
      serverFieldErrors[detail.field] ??= detail.message;
    }
  }

  function update(field: keyof typeof values, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (registerMutation.isPending) {
      return;
    }
    const errors = validate(values);
    setFieldErrors(errors);
    if (Object.values(errors).some(Boolean)) {
      return;
    }
    registerMutation.mutate(
      { name: values.name.trim(), email: values.email.trim(), password: values.password },
      { onSuccess: (data) => onSuccess(data.email) },
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {registerMutation.isError && <FormAlert>{getApiErrorMessage(registerMutation.error)}</FormAlert>}
      <Input
        label="Full name"
        name="name"
        autoComplete="name"
        required
        value={values.name}
        error={fieldErrors.name ?? serverFieldErrors.name}
        onChange={(event) => update('name', event.target.value)}
      />
      <Input
        label="Email"
        type="email"
        name="email"
        autoComplete="email"
        required
        value={values.email}
        error={fieldErrors.email ?? serverFieldErrors.email}
        onChange={(event) => update('email', event.target.value)}
      />
      <Input
        label="Password"
        type="password"
        name="password"
        autoComplete="new-password"
        required
        hint="At least 12 characters with uppercase, lowercase and a number."
        value={values.password}
        error={fieldErrors.password ?? serverFieldErrors.password}
        onChange={(event) => update('password', event.target.value)}
      />
      <Input
        label="Confirm password"
        type="password"
        name="confirmPassword"
        autoComplete="new-password"
        required
        value={values.confirmPassword}
        error={fieldErrors.confirmPassword}
        onChange={(event) => update('confirmPassword', event.target.value)}
      />
      <Button type="submit" fullWidth isLoading={registerMutation.isPending}>
        Create account
      </Button>
    </form>
  );
}
