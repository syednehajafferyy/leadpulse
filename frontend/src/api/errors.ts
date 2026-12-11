import axios from 'axios';
import type { ApiErrorDetail, ApiErrorEnvelope } from '../types/api';

export class ApiClientError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details: ReadonlyArray<ApiErrorDetail>;
  public readonly requestId: string | null;

  constructor(params: {
    readonly statusCode: number;
    readonly code: string;
    readonly message: string;
    readonly details?: ReadonlyArray<ApiErrorDetail>;
    readonly requestId?: string | null;
  }) {
    super(params.message);
    this.name = 'ApiClientError';
    this.statusCode = params.statusCode;
    this.code = params.code;
    this.details = params.details ?? [];
    this.requestId = params.requestId ?? null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isApiErrorEnvelope(value: unknown): value is ApiErrorEnvelope {
  if (!isRecord(value)) return false;
  if (value.success !== false) return false;
  if (!isRecord(value.error)) return false;
  return typeof value.error.code === 'string' && typeof value.error.message === 'string';
}

export function normalizeApiError(err: unknown): ApiClientError {
  if (err instanceof ApiClientError) {
    return err;
  }

  if (axios.isAxiosError(err)) {
    const statusCode = err.response?.status ?? 0;
    const data: unknown = err.response?.data;

    if (isApiErrorEnvelope(data)) {
      return new ApiClientError({
        statusCode,
        code: data.error.code,
        message: data.error.message,
        details: data.error.details ?? [],
        requestId: typeof data.requestId === 'string' ? data.requestId : null,
      });
    }

    if (err.code === 'ECONNABORTED') {
      return new ApiClientError({
        statusCode: 0,
        code: 'REQUEST_TIMEOUT',
        message: 'The request timed out. Please try again.',
      });
    }

    if (!err.response) {
      return new ApiClientError({
        statusCode: 0,
        code: 'NETWORK_ERROR',
        message: 'Unable to reach the LeadPulse API server. Verify the backend is running.',
      });
    }

    return new ApiClientError({
      statusCode,
      code: `HTTP_${statusCode}`,
      message: err.message || 'An unexpected API error occurred.',
    });
  }

  if (err instanceof Error) {
    return new ApiClientError({
      statusCode: 0,
      code: 'CLIENT_ERROR',
      message: err.message,
    });
  }

  return new ApiClientError({
    statusCode: 0,
    code: 'UNKNOWN_ERROR',
    message: 'An unexpected error occurred.',
  });
}

export function formatErrorDetails(err: ApiClientError): string {
  if (err.details.length === 0) {
    return err.message;
  }
  const detailText = err.details
    .map((item) => (item.path ? `${item.path}: ${item.message}` : item.message))
    .join('; ');
  return `${err.message} (${detailText})`;
}

