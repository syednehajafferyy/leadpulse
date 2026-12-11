import { AlertTriangle } from 'lucide-react';
import { formatErrorDetails, normalizeApiError } from '../../api/errors';

export function ErrorAlert({
  error,
  title = 'Request failed',
  onRetry,
}: {
  readonly error: unknown;
  readonly title?: string;
  readonly onRetry?: () => void;
}): React.JSX.Element {
  const apiError = normalizeApiError(error);

  return (
    <div
      role="alert"
      className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-900"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold">{title}</h3>
          <p className="mt-1 text-sm text-rose-800">{formatErrorDetails(apiError)}</p>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-rose-700">
            <span className="font-mono">{apiError.code}</span>
            {apiError.requestId && <span className="font-mono">reqId: {apiError.requestId}</span>}
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="font-semibold underline hover:text-rose-950"
              >
                Try again
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

