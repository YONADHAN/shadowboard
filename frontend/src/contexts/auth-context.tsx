import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, type ReactNode } from 'react';
import { clearAccessToken, getAccessToken, onSessionExpired, setAccessToken } from '../api/token-store';
import type { AuthUser, LoginRequest, RegisterRequest } from '../contracts/auth/auth.contract';
import { getHttpStatus } from '../lib/utils';
import * as authService from '../services/auth.service';
import { AuthContext, authQueryKeys, type AuthContextValue } from './auth-context-value';

async function restoreSession(): Promise<AuthUser | null> {
  if (!getAccessToken()) {
    try {
      await authService.refreshToken();
    } catch {
      return null;
    }
  }
  try {
    return await authService.getCurrentUser();
  } catch (error) {
    if (getHttpStatus(error) === 401) {
      clearAccessToken();
      return null;
    }
    throw error;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  const currentUserQuery = useQuery({
    queryKey: authQueryKeys.currentUser,
    queryFn: restoreSession,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const clearSession = useCallback(() => {
    clearAccessToken();
    queryClient.setQueryData<AuthUser | null>(authQueryKeys.currentUser, null);
    queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== authQueryKeys.all[0] });
  }, [queryClient]);

  useEffect(() => onSessionExpired(clearSession), [clearSession]);

  const login = useCallback(
    async (request: LoginRequest) => {
      const result = await authService.login(request);
      setAccessToken(result.accessToken);
      queryClient.setQueryData<AuthUser | null>(authQueryKeys.currentUser, result.user);
      return result.user;
    },
    [queryClient],
  );

  const register = useCallback((request: RegisterRequest) => authService.register(request), []);

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const logoutAll = useCallback(async () => {
    try {
      await authService.logoutAll();
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const refreshSession = useCallback(async () => {
    clearAccessToken();
    const user = await restoreSession();
    queryClient.setQueryData<AuthUser | null>(authQueryKeys.currentUser, user);
    return user;
  }, [queryClient]);

  const user = currentUserQuery.data ?? null;
  const isInitializing = currentUserQuery.isPending;

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: user !== null,
      isInitializing,
      login,
      register,
      logout,
      logoutAll,
      refreshSession,
    }),
    [user, isInitializing, login, register, logout, logoutAll, refreshSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
