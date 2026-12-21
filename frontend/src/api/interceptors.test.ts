import axios, { AxiosError, AxiosHeaders, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios';
import { beforeEach, describe, expect, it } from 'vitest';
import { API_ENDPOINTS } from './endpoints';
import { installInterceptors, refreshAccessToken, resetRefreshState } from './interceptors';
import { clearAccessToken, getAccessToken, onSessionExpired, setAccessToken } from './token-store';

interface Recorded {
  url: string;
  authorization: string | null;
  csrf: string | null;
}

function respond(config: InternalAxiosRequestConfig, status: number, data: unknown) {
  const response = { data, status, statusText: String(status), headers: {}, config };
  if (status >= 400) {
    return Promise.reject(new AxiosError('Request failed', String(status), config, null, response));
  }
  return Promise.resolve(response);
}

function createHarness(options: { refreshSucceeds?: boolean; refreshDelayMs?: number } = {}) {
  const calls: Recorded[] = [];
  let refreshCount = 0;
  let issued = 0;

  const adapter: AxiosAdapter = async (config) => {
    const headers = AxiosHeaders.from(config.headers);
    const authorization = (headers.get('Authorization') as string | undefined) ?? null;
    calls.push({ url: config.url ?? '', authorization, csrf: (headers.get('X-CSRF-Protection') as string | undefined) ?? null });

    if (config.url === API_ENDPOINTS.auth.refresh) {
      refreshCount += 1;
      await new Promise((resolve) => setTimeout(resolve, options.refreshDelayMs ?? 10));
      if (options.refreshSucceeds === false) {
        return respond(config, 401, { success: false, error: { code: 'REFRESH_TOKEN_INVALID', message: 'no' } });
      }
      issued += 1;
      return respond(config, 200, { success: true, data: { accessToken: `fresh-${issued}`, tokenType: 'Bearer', expiresIn: 900 } });
    }

    if (authorization?.startsWith('Bearer fresh-')) {
      return respond(config, 200, { success: true, data: { url: config.url } });
    }
    return respond(config, 401, { success: false, error: { code: 'TOKEN_EXPIRED', message: 'expired' } });
  };

  const client = axios.create({ adapter });
  installInterceptors(client);
  return { client, calls, refreshCount: () => refreshCount };
}

beforeEach(() => {
  clearAccessToken();
  resetRefreshState();
});

describe('axios auth interceptors', () => {
  it('attaches the in-memory access token and CSRF header', async () => {
    const { client, calls } = createHarness();
    setAccessToken('fresh-0');

    await client.get('/resource');

    expect(calls[0]).toEqual({ url: '/resource', authorization: 'Bearer fresh-0', csrf: '1' });
  });

  it('refreshes once on 401 and retries the original request', async () => {
    const { client, calls, refreshCount } = createHarness();
    setAccessToken('stale');

    const response = await client.get('/resource');

    expect(response.status).toBe(200);
    expect(refreshCount()).toBe(1);
    expect(getAccessToken()).toBe('fresh-1');
    expect(calls.map((call) => call.url)).toEqual(['/resource', API_ENDPOINTS.auth.refresh, '/resource']);
    expect(calls[1]?.authorization).toBeNull();
    expect(calls[2]?.authorization).toBe('Bearer fresh-1');
  });

  it('shares a single refresh across concurrent 401 responses', async () => {
    const { client, refreshCount } = createHarness({ refreshDelayMs: 30 });
    setAccessToken('stale');

    const responses = await Promise.all([client.get('/a'), client.get('/b'), client.get('/c'), client.get('/d')]);

    expect(responses.every((response) => response.status === 200)).toBe(true);
    expect(refreshCount()).toBe(1);
  });

  it('clears auth state and notifies when refresh fails, without retrying again', async () => {
    const { client, calls, refreshCount } = createHarness({ refreshSucceeds: false });
    setAccessToken('stale');
    let expired = 0;
    const unsubscribe = onSessionExpired(() => {
      expired += 1;
    });

    await expect(client.get('/resource')).rejects.toMatchObject({ response: { status: 401 } });

    unsubscribe();
    expect(refreshCount()).toBe(1);
    expect(expired).toBe(1);
    expect(getAccessToken()).toBeNull();
    expect(calls.filter((call) => call.url === '/resource')).toHaveLength(1);
  });

  it('does not attempt a refresh for requests that opt out', async () => {
    const { client, refreshCount } = createHarness();

    await expect(client.post('/auth/login', {}, { skipAuthRefresh: true })).rejects.toMatchObject({
      response: { status: 401 },
    });
    expect(refreshCount()).toBe(0);
  });

  it('does not recurse when the refresh endpoint itself returns 401', async () => {
    const { refreshCount } = createHarness({ refreshSucceeds: false });

    await expect(refreshAccessToken()).rejects.toBeDefined();
    expect(refreshCount()).toBe(1);
  });

  it('retries with a token refreshed by another request instead of refreshing again', async () => {
    const { client, refreshCount } = createHarness();
    setAccessToken('stale');
    await client.get('/first');
    expect(refreshCount()).toBe(1);

    const response = await client.get('/second', { headers: { Authorization: 'Bearer stale' } });

    expect(response.status).toBe(200);
    expect(refreshCount()).toBe(1);
  });
});
