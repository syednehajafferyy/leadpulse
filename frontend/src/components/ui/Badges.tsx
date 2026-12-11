import type {
  CreditTransactionReason,
  LeadStatus,
  PlanTier,
  UserRole,
  WebhookEventStatus,
} from '../../types/api';

const LEAD_STATUS_STYLES: Readonly<Record<LeadStatus, string>> = {
  NEW: 'border-neutral-300 bg-white text-neutral-700',
  AUDITED: 'border-neutral-400 bg-neutral-100 text-black',
  CONTACTED: 'border-neutral-500 bg-neutral-200 text-black',
  CONVERTED: 'border-black bg-black text-white',
};

const ROLE_STYLES: Readonly<Record<UserRole, string>> = {
  ADMIN: 'border-black bg-black text-white',
  MANAGER: 'border-neutral-400 bg-neutral-100 text-black',
  AGENT: 'border-neutral-300 bg-white text-neutral-700',
};

const PLAN_STYLES: Readonly<Record<PlanTier, string>> = {
  STARTER: 'border-neutral-300 bg-white text-neutral-700',
  PRO: 'border-neutral-400 bg-neutral-100 text-black',
  ENTERPRISE: 'border-black bg-black text-white',
};

const WEBHOOK_STATUS_STYLES: Readonly<Record<WebhookEventStatus, string>> = {
  PENDING: 'border-neutral-300 bg-white text-neutral-700',
  PROCESSED: 'border-black bg-black text-white',
  FAILED: 'border-black bg-white text-black underline',
  IGNORED: 'border-neutral-300 bg-neutral-100 text-neutral-600',
};

export function LeadStatusBadge({ status }: { readonly status: LeadStatus }): React.JSX.Element {
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium tracking-wide uppercase ${LEAD_STATUS_STYLES[status]}`}
    >
      {status}
    </span>
  );
}

export function RoleBadge({ role }: { readonly role: UserRole }): React.JSX.Element {
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium tracking-wide uppercase ${ROLE_STYLES[role]}`}
    >
      {role}
    </span>
  );
}

export function PlanTierBadge({ tier }: { readonly tier: PlanTier }): React.JSX.Element {
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium tracking-wide uppercase ${PLAN_STYLES[tier]}`}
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
      className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium tracking-wide uppercase ${WEBHOOK_STATUS_STYLES[status]}`}
    >
      {status}
    </span>
  );
}

export function ScoreBadge({ score }: { readonly score: number }): React.JSX.Element {
  const tone =
    score >= 70
      ? 'border-black bg-black text-white'
      : score >= 40
        ? 'border-neutral-400 bg-neutral-100 text-black'
        : 'border-neutral-300 bg-white text-neutral-700';

  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium tabular-nums ${tone}`}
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
      <span className="inline-flex items-center rounded border border-neutral-300 bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-black">
        Redis Cached{durationMs !== undefined ? ` (${durationMs}ms)` : ''}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded border border-black bg-black px-2 py-0.5 text-[11px] font-medium text-white">
      Live Audit{durationMs !== undefined ? ` (${durationMs}ms)` : ''}
    </span>
  );
}

export function TransactionReasonLabel({
  reason,
}: {
  readonly reason: CreditTransactionReason;
}): React.JSX.Element {
  return (
    <span className="inline-flex items-center rounded border border-neutral-300 bg-white px-2 py-0.5 text-[11px] font-medium text-neutral-800">
      {reason.replace(/_/g, ' ')}
    </span>
  );
}
