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
      className="rounded-md border border-black border-l-4 bg-neutral-50 p-4 text-black"
    >
      <h3 className="text-sm font-semibold">{title}</h3>
      <p className="mt-1 text-sm text-neutral-800">{formatErrorDetails(apiError)}</p>
      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-neutral-600">
        <span className="font-mono">{apiError.code}</span>
        {apiError.requestId && <span className="font-mono">reqId: {apiError.requestId}</span>}
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="font-medium text-black underline underline-offset-2 hover:text-neutral-700"
          >
            Try again
          </button>
        )}
      </div>
    </div>
  );
}
