import { X } from 'lucide-react';
import type { BulkAuditSummaryDto } from '../../types/api';
import { CacheOriginBadge, ScoreBadge } from '../ui/Badges';

export interface BulkAuditModalProps {
  readonly summary: BulkAuditSummaryDto | null;
  readonly onClose: () => void;
}

export function BulkAuditModal({
  summary,
  onClose,
}: BulkAuditModalProps): React.JSX.Element | null {
  if (!summary) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-audit-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-neutral-300 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-4">
          <div>
            <h2 id="bulk-audit-title" className="text-base font-semibold text-black">
              Bulk Audit Results
            </h2>
            <p className="mt-0.5 text-xs text-neutral-500 tabular-nums">
              Total {summary.total} · Succeeded {summary.succeeded} · Failed {summary.failed}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-neutral-500 hover:bg-neutral-100 hover:text-black"
            aria-label="Close bulk audit summary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 divide-y divide-neutral-200 overflow-y-auto p-5">
          {summary.results.map((item) => (
            <div key={item.leadId} className="flex items-start justify-between gap-4 py-3 first:pt-0">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex rounded border px-1.5 py-0.5 text-[10px] font-medium uppercase ${
                      item.success
                        ? 'border-black bg-black text-white'
                        : 'border-black bg-white text-black'
                    }`}
                  >
                    {item.success ? 'OK' : 'Failed'}
                  </span>
                  <span className="truncate font-mono text-xs font-medium text-black">
                    {item.data?.domain ?? item.leadId}
                  </span>
                </div>
                {item.success && item.data ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-neutral-600 tabular-nums">
                    <CacheOriginBadge
                      fromCache={item.data.fromCache}
                      durationMs={item.data.durationMs}
                    />
                    <ScoreBadge score={item.data.opportunityScore} />
                    <span>{item.data.creditCharged} credit</span>
                  </div>
                ) : (
                  <p className="mt-1.5 text-xs text-neutral-700">
                    {item.error?.code}: {item.error?.message ?? 'Audit failed'}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="flex justify-end border-t border-neutral-200 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-black px-4 py-1.5 text-xs font-medium text-white hover:bg-neutral-800"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
