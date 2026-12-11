import { AxiosError, AxiosHeaders, type AxiosAdapter, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { describe, expect, it, vi } from 'vitest';
import { createAuthApi } from '../api/auth.api';
import { createApiClient } from '../api/client';
import { ApiClientError } from '../api/errors';
import type { AuthSessionDto } from '../types/api';

const SAMPLE_SESSION: AuthSessionDto = {
  accessToken: 'rotated-access-jwt-2',
  expiresInSeconds: 900,
  user: {
    id: '11111111-1111-4111-8111-111111111111',
    workspaceId: '22222222-2222-4222-8222-222222222222',
    name: 'Amina Tariq',
    email: 'admin@leadpulse.local',
    role: 'ADMIN',
    isActive: true,
    createdAt: '2026-12-09T00:00:00.000Z',
    updatedAt: '2026-12-09T00:00:00.000Z',
  },
  workspace: {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'LeadPulse Demo Agency',
    slug: 'leadpulse-demo-agency',
    auditCredits: 25,
    planTier: 'PRO',
    createdAt: '2026-12-09T00:00:00.000Z',
    updatedAt: '2026-12-09T00:00:00.000Z',
  },
};

function makeOkResponse<T>(
  config: InternalAxiosRequestConfig,
  data: T,
  status = 200,
): AxiosResponse<T> {
  return {
    data,
    status,
    statusText: 'OK',
    headers: new AxiosHeaders(),
    config,
  };
}

function makeHttpError(
  config: InternalAxiosRequestConfig,
  status: number,
  code: string,
  message: string,
  requestId = 'req-test-123',
): AxiosError {
  const response: AxiosResponse = {
    data: {
      success: false,
      error: { code, message },
      requestId,
    },
    status,
    statusText: 'Error',
    headers: new AxiosHeaders(),
    config,
  };
  return new AxiosError(message, AxiosError.ERR_BAD_REQUEST, config, undefined, response);
}

describe('Axios API Client & Single-Flight 401 Silent Refresh Concurrency', () => {
  it('attaches Bearer token from memory on protected requests, enables withCredentials, and never writes to localStorage', async () => {
    window.localStorage.clear();
    const seenHeaders: Array<{ readonly url: string; readonly auth: string | undefined; readonly withCredentials: boolean | undefined }> = [];

    const adapter: AxiosAdapter = async (config) => {
      const headers = AxiosHeaders.from(config.headers);
      const authHeader = headers.get('Authorization');
      seenHeaders.push({
        url: config.url ?? '',
        auth: typeof authHeader === 'string' ? authHeader : undefined,
        withCredentials: config.withCredentials,
      });

      return makeOkResponse(config, { success: true, data: { ok: true } });
    };

    const client = createApiClient({ baseURL: '/api/v1', adapter });
    client.setAccessToken('in-memory-jwt-1');

    await client.http.get('/leads');
    await client.http.post('/auth/login', { email: 'a@b.com', password: 'secret' });

    expect(seenHeaders).toEqual([
      { url: '/leads', auth: 'Bearer in-memory-jwt-1', withCredentials: true },
      { url: '/auth/login', auth: undefined, withCredentials: true },
    ]);
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it('queues 4 concurrent 401 responses behind strictly ONE /auth/refresh flight and replays all 4 requests', async () => {
    let refreshCallCount = 0;

    const adapter: AxiosAdapter = async (config) => {
      const url = config.url ?? '';
      const headers = AxiosHeaders.from(config.headers);
      const auth = headers.get('Authorization');

      if (url.endsWith('/auth/refresh')) {
        refreshCallCount += 1;
        // Simulate async network delay so all 4 concurrent 401s pile onto the same refresh flight
        await new Promise((resolve) => setTimeout(resolve, 25));
        return makeOkResponse(config, { success: true, data: SAMPLE_SESSION });
      }

      if (auth === 'Bearer expired-jwt-1') {
        throw makeHttpError(config, 401, 'TOKEN_EXPIRED', 'Access token expired');
      }

      if (auth === `Bearer ${SAMPLE_SESSION.accessToken}`) {
        return makeOkResponse(config, { success: true, data: { endpoint: url } });
      }

      throw makeHttpError(config, 401, 'UNAUTHORIZED', 'Missing token');
    };

    const client = createApiClient({ baseURL: '/api/v1', adapter });
    const onSessionRefreshed = vi.fn();
    const onSessionExpired = vi.fn();
    client.setCallbacks({ onSessionRefreshed, onSessionExpired });
    client.setAccessToken('expired-jwt-1');

    const responses = await Promise.all([
      client.http.get('/leads?page=1'),
      client.http.get('/leads?page=2'),
      client.http.get('/auth/me'),
      client.http.get('/billing/summary'),
    ]);

    expect(refreshCallCount).toBe(1);
    expect(onSessionRefreshed).toHaveBeenCalledTimes(1);
    expect(onSessionRefreshed).toHaveBeenCalledWith(SAMPLE_SESSION);
    expect(onSessionExpired).not.toHaveBeenCalled();
    expect(client.getAccessToken()).toBe(SAMPLE_SESSION.accessToken);
    expect(responses.map((r) => r.data.data.endpoint)).toEqual([
      '/leads?page=1',
      '/leads?page=2',
      '/auth/me',
      '/billing/summary',
    ]);
  });

  it('clears in-memory token, notifies onSessionExpired once, and rejects all queued callers when refresh fails', async () => {
    let refreshCallCount = 0;

    const adapter: AxiosAdapter = async (config) => {
      const url = config.url ?? '';
      if (url.endsWith('/auth/refresh')) {
        refreshCallCount += 1;
        await new Promise((resolve) => setTimeout(resolve, 20));
        throw makeHttpError(
          config,
          401,
          'TOKEN_REUSE_DETECTED',
          'Refresh token reuse detected; session family revoked',
        );
      }
      throw makeHttpError(config, 401, 'TOKEN_EXPIRED', 'Access token expired');
    };

    const client = createApiClient({ baseURL: '/api/v1', adapter });
    const onSessionExpired = vi.fn();
    client.setCallbacks({ onSessionExpired });
    client.setAccessToken('stale-jwt');

    const results = await Promise.allSettled([
      client.http.get('/leads'),
      client.http.get('/auth/me'),
      client.http.get('/users'),
    ]);

    expect(refreshCallCount).toBe(1);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
    expect(client.getAccessToken()).toBeNull();

    for (const outcome of results) {
      expect(outcome.status).toBe('rejected');
      if (outcome.status === 'rejected') {
        expect(outcome.reason).toBeInstanceOf(ApiClientError);
        const apiErr = outcome.reason as ApiClientError;
        expect(apiErr.statusCode).toBe(401);
        expect(apiErr.code).toBe('TOKEN_REUSE_DETECTED');
      }
    }
  });

  it('never enters an infinite refresh loop if the retried request also returns 401', async () => {
    let refreshCallCount = 0;
    let leadCallCount = 0;

    const adapter: AxiosAdapter = async (config) => {
      const url = config.url ?? '';
      if (url.endsWith('/auth/refresh')) {
        refreshCallCount += 1;
        return makeOkResponse(config, { success: true, data: SAMPLE_SESSION });
      }
      leadCallCount += 1;
      throw makeHttpError(config, 401, 'UNAUTHORIZED', 'Still unauthorized');
    };

    const client = createApiClient({ baseURL: '/api/v1', adapter });
    client.setAccessToken('expired-jwt');

    await expect(client.http.get('/leads')).rejects.toMatchObject({
      statusCode: 401,
      code: 'UNAUTHORIZED',
    });

    expect(refreshCallCount).toBe(1);
    expect(leadCallCount).toBe(2);
  });

  it('does not trigger refresh on /auth/login 401 and clears token on logout even when logout fails', async () => {
    let refreshCallCount = 0;

    const adapter: AxiosAdapter = async (config) => {
      const url = config.url ?? '';
      if (url.endsWith('/auth/refresh')) {
        refreshCallCount += 1;
        return makeOkResponse(config, { success: true, data: SAMPLE_SESSION });
      }
      if (url.endsWith('/auth/login')) {
        throw makeHttpError(config, 401, 'INVALID_CREDENTIALS', 'Invalid email or password');
      }
      if (url.endsWith('/auth/logout')) {
        throw makeHttpError(config, 500, 'INTERNAL_ERROR', 'Temporary logout outage');
      }
      return makeOkResponse(config, { success: true, data: {} });
    };

    const client = createApiClient({ baseURL: '/api/v1', adapter });
    const authApi = createAuthApi(client);

    await expect(
      authApi.login({ email: 'wrong@example.com', password: 'bad' }),
    ).rejects.toMatchObject({
      statusCode: 401,
      code: 'INVALID_CREDENTIALS',
    });
    expect(refreshCallCount).toBe(0);

    client.setAccessToken('active-jwt');
    await expect(authApi.logout()).rejects.toMatchObject({
      statusCode: 500,
      code: 'INTERNAL_ERROR',
    });
    expect(client.getAccessToken()).toBeNull();
  });
});

