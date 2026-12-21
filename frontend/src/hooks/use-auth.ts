import { useMutation } from '@tanstack/react-query';
import { useContext } from 'react';
import { AuthContext, type AuthContextValue } from '../contexts/auth-context-value';
import type {
  LoginRequest,
  RegisterRequest,
  ResendVerificationRequest,
  VerifyEmailRequest,
  VerifyOtpRequest,
} from '../contracts/auth/auth.contract';
import * as authService from '../services/auth.service';

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

export function useLoginMutation() {
  const { login } = useAuth();
  return useMutation({ mutationFn: (request: LoginRequest) => login(request) });
}

export function useRegisterMutation() {
  const { register } = useAuth();
  return useMutation({ mutationFn: (request: RegisterRequest) => register(request) });
}

export function useLogoutMutation() {
  const { logout } = useAuth();
  return useMutation({ mutationFn: () => logout() });
}

export function useLogoutAllMutation() {
  const { logoutAll } = useAuth();
  return useMutation({ mutationFn: () => logoutAll() });
}

export function useVerifyEmailMutation() {
  return useMutation({ mutationFn: (request: VerifyEmailRequest) => authService.verifyEmail(request) });
}

export function useVerifyOtpMutation() {
  return useMutation({ mutationFn: (request: VerifyOtpRequest) => authService.verifyOtp(request) });
}

export function useResendVerificationMutation() {
  return useMutation({ mutationFn: (request: ResendVerificationRequest) => authService.resendVerification(request) });
}
