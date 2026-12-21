import { createContext } from 'react';
import type { AuthUser, LoginRequest, RegisterData, RegisterRequest } from '../contracts/auth/auth.contract';

export interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  login: (request: LoginRequest) => Promise<AuthUser>;
  register: (request: RegisterRequest) => Promise<RegisterData>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  refreshSession: () => Promise<AuthUser | null>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export const authQueryKeys = {
  all: ['auth'] as const,
  currentUser: ['auth', 'current-user'] as const,
};
