import type { ApiSuccessResponse, MessageData } from '../common/api-response';

export type UserRole = 'USER' | 'ADMIN';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isEmailVerified: boolean;
}

export interface RegisterRequest {
  name: string;
  email: string;
  password: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface VerifyEmailRequest {
  token: string;
}

export interface VerifyOtpRequest {
  email: string;
  otp: string;
}

export interface ResendVerificationRequest {
  email: string;
}

export interface RegisterData extends MessageData {
  email: string;
}

export interface AuthTokenData {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
}

export interface AuthData extends AuthTokenData {
  user: AuthUser;
}

export interface VerifyEmailData extends MessageData {
  verified: true;
}

export interface LogoutAllData extends MessageData {
  revokedSessions: number;
}

export type RegisterResponse = ApiSuccessResponse<RegisterData>;
export type AuthResponse = ApiSuccessResponse<AuthData>;
export type CurrentUserResponse = ApiSuccessResponse<AuthUser>;
export type TokenRefreshResponse = ApiSuccessResponse<AuthTokenData>;
export type VerifyEmailResponse = ApiSuccessResponse<VerifyEmailData>;
export type ResendVerificationResponse = ApiSuccessResponse<MessageData>;
export type LogoutResponse = ApiSuccessResponse<MessageData>;
export type LogoutAllResponse = ApiSuccessResponse<LogoutAllData>;

export const AUTH_ERROR_CODES = {
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  EMAIL_NOT_VERIFIED: 'EMAIL_NOT_VERIFIED',
  ACCOUNT_DISABLED: 'ACCOUNT_DISABLED',
  INVALID_OTP: 'INVALID_OTP',
  INVALID_VERIFICATION_TOKEN: 'INVALID_VERIFICATION_TOKEN',
  VERIFICATION_TOKEN_EXPIRED: 'VERIFICATION_TOKEN_EXPIRED',
  VERIFICATION_TOKEN_USED: 'VERIFICATION_TOKEN_USED',
  RATE_LIMITED: 'RATE_LIMITED',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
} as const;
