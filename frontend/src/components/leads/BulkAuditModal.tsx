import { AlertCircle, CheckCircle2, X } from 'lucide-react';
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
    >
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 id="bulk-audit-title" className="text-lg font-bold text-slate-900">
              Bulk Audit Execution Summary
            </h2>
            <p className="text-xs text-slate-500">
              Total: {summary.total} · Succeeded: {summary.succeeded} · Failed: {summary.failed}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close bulk audit summary"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 divide-y divide-slate-100 overflow-y-auto p-6">
          {summary.results.map((item) => (
            <div key={item.leadId} className="flex items-start justify-between gap-4 py-3 first:pt-0">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  {item.success ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                  )}
                  <span className="truncate font-mono text-xs font-semibold text-slate-900">
                    {item.data?.domain ?? item.leadId}
                  </span>
                </div>
                {item.success && item.data ? (
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    <CacheOriginBadge
                      fromCache={item.data.fromCache}
                      durationMs={item.data.durationMs}
                    />
                    <ScoreBadge score={item.data.opportunityScore} />
                    <span>{item.data.creditCharged} credit charged</span>
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-rose-700">
                    {item.error?.code}: {item.error?.message ?? 'Audit failed'}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="flex justify-end border-t border-slate-200 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

