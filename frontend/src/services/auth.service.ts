import { apiClient } from '../api/axios';
import { API_ENDPOINTS } from '../api/endpoints';
import { refreshAccessToken } from '../api/interceptors';
import type {
  AuthData,
  AuthResponse,
  AuthUser,
  CurrentUserResponse,
  LoginRequest,
  LogoutAllData,
  LogoutAllResponse,
  RegisterData,
  RegisterRequest,
  RegisterResponse,
  ResendVerificationRequest,
  ResendVerificationResponse,
  VerifyEmailData,
  VerifyEmailRequest,
  VerifyEmailResponse,
  VerifyOtpRequest,
} from '../contracts/auth/auth.contract';
import type { MessageData } from '../contracts/common/api-response';

const publicRequest = { skipAuthRefresh: true } as const;

export async function register(request: RegisterRequest): Promise<RegisterData> {
  const response = await apiClient.post<RegisterResponse>(API_ENDPOINTS.auth.register, request, publicRequest);
  return response.data.data;
}

export async function login(request: LoginRequest): Promise<AuthData> {
  const response = await apiClient.post<AuthResponse>(API_ENDPOINTS.auth.login, request, publicRequest);
  return response.data.data;
}

export async function verifyEmail(request: VerifyEmailRequest): Promise<VerifyEmailData> {
  const response = await apiClient.post<VerifyEmailResponse>(API_ENDPOINTS.auth.verifyEmail, request, publicRequest);
  return response.data.data;
}

export async function verifyOtp(request: VerifyOtpRequest): Promise<VerifyEmailData> {
  const response = await apiClient.post<VerifyEmailResponse>(API_ENDPOINTS.auth.verifyEmail, request, publicRequest);
  return response.data.data;
}

export async function resendVerification(request: ResendVerificationRequest): Promise<MessageData> {
  const response = await apiClient.post<ResendVerificationResponse>(
    API_ENDPOINTS.auth.resendVerification,
    request,
    publicRequest,
  );
  return response.data.data;
}

export function refreshToken(): Promise<string> {
  return refreshAccessToken();
}

export async function logout(): Promise<void> {
  await apiClient.post(API_ENDPOINTS.auth.logout, null, publicRequest);
}

export async function logoutAll(): Promise<LogoutAllData> {
  const response = await apiClient.post<LogoutAllResponse>(API_ENDPOINTS.auth.logoutAll);
  return response.data.data;
}

export async function getCurrentUser(): Promise<AuthUser> {
  const response = await apiClient.get<CurrentUserResponse>(API_ENDPOINTS.auth.me);
  return response.data.data;
}
