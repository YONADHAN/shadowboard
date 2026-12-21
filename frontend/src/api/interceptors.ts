import { AxiosHeaders, isAxiosError, type AxiosError, type AxiosInstance, type InternalAxiosRequestConfig } from 'axios';
import type { TokenRefreshResponse } from '../contracts/auth/auth.contract';
import { API_ENDPOINTS } from './endpoints';
import { clearAccessToken, getAccessToken, notifySessionExpired, setAccessToken } from './token-store';

declare module 'axios' {
  interface AxiosRequestConfig {
    skipAuthRefresh?: boolean;
    retriedAfterRefresh?: boolean;
  }
}

export const CSRF_HEADER = 'X-CSRF-Protection';
const REFRESH_LOCK_NAME = 'shadowboard-auth-refresh';

let refreshClient: AxiosInstance | null = null;
let refreshPromise: Promise<string> | null = null;

function withCrossTabLock<T>(task: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  return locks ? locks.request(REFRESH_LOCK_NAME, task) : task();
}

function bearer(token: string): string {
  return `Bearer ${token}`;
}

export function refreshAccessToken(): Promise<string> {
  if (!refreshClient) {
    return Promise.reject(new Error('API client interceptors are not installed'));
  }
  const client = refreshClient;

  refreshPromise ??= withCrossTabLock(async () => {
    const response = await client.post<TokenRefreshResponse>(API_ENDPOINTS.auth.refresh, null, { skipAuthRefresh: true });
    return response.data.data.accessToken;
  })
    .then((token) => {
      setAccessToken(token);
      return token;
    })
    .catch((error: unknown) => {
      clearAccessToken();
      notifySessionExpired();
      throw error;
    })
    .finally(() => {
      refreshPromise = null;
    });

  return refreshPromise;
}

export function resetRefreshState(): void {
  refreshPromise = null;
}

function attachAccessToken(config: InternalAxiosRequestConfig): InternalAxiosRequestConfig {
  const headers = AxiosHeaders.from(config.headers);
  headers.set(CSRF_HEADER, '1');
  const token = getAccessToken();
  if (token && !config.skipAuthRefresh && !headers.has('Authorization')) {
    headers.set('Authorization', bearer(token));
  }
  config.headers = headers;
  return config;
}

export function installInterceptors(client: AxiosInstance): void {
  refreshClient = client;

  client.interceptors.request.use(attachAccessToken);

  client.interceptors.response.use(undefined, async (error: unknown) => {
    if (!isAxiosError(error)) {
      throw error;
    }
    const failed = error as AxiosError;
    const config = failed.config;
    if (!config || failed.response?.status !== 401 || config.skipAuthRefresh || config.retriedAfterRefresh) {
      throw error;
    }

    config.retriedAfterRefresh = true;
    const headers = AxiosHeaders.from(config.headers);
    const sentAuthorization = headers.get('Authorization');
    const currentToken = getAccessToken();

    let token: string;
    if (currentToken && sentAuthorization !== bearer(currentToken)) {
      token = currentToken;
    } else {
      try {
        token = await refreshAccessToken();
      } catch {
        throw error;
      }
    }

    headers.set('Authorization', bearer(token));
    config.headers = headers;
    return client.request(config);
  });
}
