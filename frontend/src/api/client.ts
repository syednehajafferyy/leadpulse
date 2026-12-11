import axios, {
  AxiosHeaders,
  type AxiosAdapter,
  type AxiosInstance,
  type InternalAxiosRequestConfig,
} from 'axios';
import { frontendEnv } from '../config/env';
import type { ApiSuccessEnvelope, AuthSessionDto } from '../types/api';
import { ApiClientError, normalizeApiError } from './errors';

declare module 'axios' {
  export interface InternalAxiosRequestConfig {
    _lpAuthRetried?: boolean;
  }
}

const AUTH_EXEMPT_PATH_SUFFIXES: ReadonlyArray<string> = [
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
];

function isAuthExemptRequest(url: string | undefined): boolean {
  if (!url) return false;
  const pathname = url.split('?')[0] ?? url;
  return AUTH_EXEMPT_PATH_SUFFIXES.some((suffix) => pathname.endsWith(suffix));
}

export interface ApiClientCallbacks {
  readonly onSessionRefreshed?: (session: AuthSessionDto) => void;
  readonly onSessionExpired?: (error: ApiClientError) => void;
}

export interface CreateApiClientOptions {
  readonly baseURL?: string;
  readonly adapter?: AxiosAdapter;
  readonly timeoutMs?: number;
}

export interface LeadPulseApiClient {
  readonly http: AxiosInstance;
  getAccessToken(): string | null;
  setAccessToken(token: string | null): void;
  clearAccessToken(): void;
  setCallbacks(callbacks: ApiClientCallbacks): void;
  refreshSession(): Promise<AuthSessionDto>;
}

/**
 * Creates a strictly typed Axios client with:
 * - In-memory-only Access Token storage (never localStorage/sessionStorage).
 * - `withCredentials: true` so the backend-managed HttpOnly refresh cookie travels automatically.
 * - Single-flight 401 refresh concurrency queue: N simultaneous 401s trigger strictly 1
 *   `POST /auth/refresh` request and replay all queued requests with the rotated Access JWT.
 */
export function createApiClient(options: CreateApiClientOptions = {}): LeadPulseApiClient {
  const baseURL = options.baseURL ?? frontendEnv.apiBaseUrl;
  const timeout = options.timeoutMs ?? 30_000;

  // In-memory only: never persisted to localStorage, sessionStorage, or readable cookies.
  let accessToken: string | null = null;
  let callbacks: ApiClientCallbacks = {};
  let inFlightRefresh: Promise<AuthSessionDto> | null = null;

  // Dedicated Axios instance for /auth/refresh without the 401 retry interceptor to prevent loops.
  const refreshHttp = axios.create({
    baseURL,
    withCredentials: true,
    timeout,
    headers: {
      'Content-Type': 'application/json',
    },
    ...(options.adapter ? { adapter: options.adapter } : {}),
  });

  const http = axios.create({
    baseURL,
    withCredentials: true,
    timeout,
    headers: {
      'Content-Type': 'application/json',
    },
    ...(options.adapter ? { adapter: options.adapter } : {}),
  });

  async function executeSingleFlightRefresh(): Promise<AuthSessionDto> {
    if (inFlightRefresh !== null) {
      return inFlightRefresh;
    }

    const refreshPromise = refreshHttp
      .post<ApiSuccessEnvelope<AuthSessionDto>>('/auth/refresh')
      .then((response) => {
        const session = response.data.data;
        accessToken = session.accessToken;
        callbacks.onSessionRefreshed?.(session);
        return session;
      })
      .catch((err: unknown) => {
        const normalized = normalizeApiError(err);
        accessToken = null;
        callbacks.onSessionExpired?.(normalized);
        throw normalized;
      })
      .finally(() => {
        inFlightRefresh = null;
      });

    inFlightRefresh = refreshPromise;
    return refreshPromise;
  }

  http.interceptors.request.use((config: InternalAxiosRequestConfig) => {
    if (accessToken && !isAuthExemptRequest(config.url)) {
      const headers = AxiosHeaders.from(config.headers);
      headers.set('Authorization', `Bearer ${accessToken}`);
      config.headers = headers;
    }
    return config;
  });

  http.interceptors.response.use(
    (response) => response,
    async (error: unknown) => {
      if (!axios.isAxiosError(error)) {
        return Promise.reject(normalizeApiError(error));
      }

      const originalConfig = error.config;
      const status = error.response?.status;

      if (
        status === 401 &&
        originalConfig &&
        !isAuthExemptRequest(originalConfig.url) &&
        !originalConfig._lpAuthRetried
      ) {
        originalConfig._lpAuthRetried = true;

        const session = await executeSingleFlightRefresh();

        const retryHeaders = AxiosHeaders.from(originalConfig.headers);
        retryHeaders.set('Authorization', `Bearer ${session.accessToken}`);
        originalConfig.headers = retryHeaders;

        return http.request(originalConfig);
      }

      return Promise.reject(normalizeApiError(error));
    },
  );

  return {
    http,
    getAccessToken: () => accessToken,
    setAccessToken: (token: string | null) => {
      accessToken = token;
    },
    clearAccessToken: () => {
      accessToken = null;
    },
    setCallbacks: (nextCallbacks: ApiClientCallbacks) => {
      callbacks = nextCallbacks;
    },
    refreshSession: executeSingleFlightRefresh,
  };
}

export const apiClient: LeadPulseApiClient = createApiClient();
