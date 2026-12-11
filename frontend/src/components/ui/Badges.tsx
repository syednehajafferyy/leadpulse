import type {
  CreditTransactionReason,
  LeadStatus,
  PlanTier,
  UserRole,
  WebhookEventStatus,
} from '../../types/api';

const LEAD_STATUS_STYLES: Readonly<Record<LeadStatus, string>> = {
  NEW: 'bg-slate-100 text-slate-700 ring-slate-200',
  AUDITED: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  CONTACTED: 'bg-amber-50 text-amber-800 ring-amber-200',
  CONVERTED: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
};

const ROLE_STYLES: Readonly<Record<UserRole, string>> = {
  ADMIN: 'bg-violet-50 text-violet-700 ring-violet-200',
  MANAGER: 'bg-sky-50 text-sky-700 ring-sky-200',
  AGENT: 'bg-slate-100 text-slate-700 ring-slate-200',
};

const PLAN_STYLES: Readonly<Record<PlanTier, string>> = {
  STARTER: 'bg-slate-100 text-slate-700 ring-slate-200',
  PRO: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  ENTERPRISE: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
};

const WEBHOOK_STATUS_STYLES: Readonly<Record<WebhookEventStatus, string>> = {
  PENDING: 'bg-amber-50 text-amber-800 ring-amber-200',
  PROCESSED: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  FAILED: 'bg-rose-50 text-rose-700 ring-rose-200',
  IGNORED: 'bg-slate-100 text-slate-600 ring-slate-200',
};

export function LeadStatusBadge({ status }: { readonly status: LeadStatus }): React.JSX.Element {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${LEAD_STATUS_STYLES[status]}`}
    >
      {status}
    </span>
  );
}

export function RoleBadge({ role }: { readonly role: UserRole }): React.JSX.Element {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${ROLE_STYLES[role]}`}
    >
      {role}
    </span>
  );
}

export function PlanTierBadge({ tier }: { readonly tier: PlanTier }): React.JSX.Element {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${PLAN_STYLES[tier]}`}
    >
      {tier}
    </span>
  );
}

export function WebhookStatusBadge({
  status,
}: {
  readonly status: WebhookEventStatus;
}): React.JSX.Element {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${WEBHOOK_STATUS_STYLES[status]}`}
    >
      {status}
    </span>
  );
}

export function ScoreBadge({ score }: { readonly score: number }): React.JSX.Element {
  const tone =
    score >= 70
      ? 'bg-emerald-50 text-emerald-800 ring-emerald-200'
      : score >= 40
        ? 'bg-amber-50 text-amber-800 ring-amber-200'
        : 'bg-slate-100 text-slate-700 ring-slate-200';

  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ring-1 ring-inset ${tone}`}
    >
      {score}/100
    </span>
  );
}

export function CacheOriginBadge({
  fromCache,
  durationMs,
}: {
  readonly fromCache: boolean;
  readonly durationMs?: number;
}): React.JSX.Element {
  if (fromCache) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-700 ring-1 ring-inset ring-sky-200">
        Redis Cached{durationMs !== undefined ? ` (${durationMs}ms)` : ''}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
      Live Audit{durationMs !== undefined ? ` (${durationMs}ms)` : ''}
    </span>
  );
}

export function TransactionReasonLabel({
  reason,
}: {
  readonly reason: CreditTransactionReason;
}): React.JSX.Element {
  const label = reason.replace(/_/g, ' ');
  return (
    <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
      {label}
    </span>
  );
}

