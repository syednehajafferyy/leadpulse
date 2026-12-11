import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Coins,
  CreditCard,
  ExternalLink,
  RefreshCw,
  Shield,
  Sliders,
  Webhook,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Can } from '../components/guards/RoleGuard';
import {
  PlanTierBadge,
  TransactionReasonLabel,
  WebhookStatusBadge,
} from '../components/ui/Badges';
import { ErrorAlert } from '../components/ui/ErrorAlert';
import { useToast } from '../components/ui/ToastProvider';
import { useAuth } from '../context/AuthContext';
import {
  useBillingSummary,
  useCheckoutSessionStatus,
  useCreateCheckout,
  useCreditTransactions,
  useOverrideQuota,
  useWebhookLogs,
} from '../hooks/useBilling';
import type { CreditPackId, PlanTier } from '../types/api';

function formatUsdCents(cents: number, currency: string): string {
  const amount = (cents / 100).toFixed(2);
  return currency.toLowerCase() === 'usd' ? `$${amount}` : `${amount} ${currency.toUpperCase()}`;
}

export function BillingPage(): React.JSX.Element {
  const { user, workspace, syncWorkspace, refreshProfile } = useAuth();
  const { pushToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const isAdmin = user?.role === 'ADMIN';
  const canViewBilling = user?.role === 'ADMIN' || user?.role === 'MANAGER';

  const checkoutReturnStatus = searchParams.get('status');
  const checkoutSessionId = searchParams.get('session_id');

  const summaryQuery = useBillingSummary(canViewBilling);
  const sessionStatusQuery = useCheckoutSessionStatus(
    checkoutReturnStatus === 'success' && checkoutSessionId ? checkoutSessionId : null,
  );
  const createCheckout = useCreateCheckout();
  const overrideQuota = useOverrideQuota();

  // ADMIN console states
  const [adminTab, setAdminTab] = useState<'webhooks' | 'transactions' | 'quota'>('webhooks');
  const [webhookPage, setWebhookPage] = useState(1);
  const [txPage, setTxPage] = useState(1);

  const webhooksQuery = useWebhookLogs(webhookPage, 10, isAdmin && adminTab === 'webhooks');
  const transactionsQuery = useCreditTransactions(txPage, 10, isAdmin && adminTab === 'transactions');

  // Quota override form state
  const [quotaCredits, setQuotaCredits] = useState('');
  const [quotaPlanTier, setQuotaPlanTier] = useState<'' | PlanTier>('');
  const [quotaNote, setQuotaNote] = useState('');
  const [quotaError, setQuotaError] = useState<unknown>(null);

  const [checkoutError, setCheckoutError] = useState<unknown>(null);
  const [launchingPackId, setLaunchingPackId] = useState<CreditPackId | null>(null);

  useEffect(() => {
    if (summaryQuery.data?.workspace) {
      syncWorkspace(summaryQuery.data.workspace);
      if (quotaCredits === '') {
        setQuotaCredits(String(summaryQuery.data.workspace.auditCredits));
      }
    }
  }, [summaryQuery.data, syncWorkspace, quotaCredits]);

  async function handleStartCheckout(packId: CreditPackId): Promise<void> {
    setCheckoutError(null);
    setLaunchingPackId(packId);
    try {
      const result = await createCheckout.mutateAsync(packId);
      pushToast({
        variant: 'info',
        title: 'Redirecting to Stripe Test Checkout',
        description: `Opening session ${result.sessionId} for ${result.pack.name}.`,
      });
      window.location.assign(result.checkoutUrl);
    } catch (err: unknown) {
      setCheckoutError(err);
    } finally {
      setLaunchingPackId(null);
    }
  }

  async function handleRefreshBalance(): Promise<void> {
    await Promise.all([summaryQuery.refetch(), refreshProfile()]);
    pushToast({ variant: 'info', title: 'Workspace credit balance refreshed' });
  }

  async function handleQuotaSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setQuotaError(null);

    const parsedCredits = Number.parseInt(quotaCredits, 10);
    if (Number.isNaN(parsedCredits) || parsedCredits < 0 || parsedCredits > 100_000) {
      setQuotaError(new Error('Audit credits must be an integer between 0 and 100,000.'));
      return;
    }

    try {
      const updated = await overrideQuota.mutateAsync({
        auditCredits: parsedCredits,
        ...(quotaPlanTier ? { planTier: quotaPlanTier } : {}),
        ...(quotaNote.trim() ? { reasonNote: quotaNote.trim() } : {}),
      });
      setQuotaNote('');
      pushToast({
        variant: 'success',
        title: 'Workspace quota updated',
        description: `Balance set to ${updated.auditCredits} credits (${updated.planTier}). Logged as ADMIN_OVERRIDE.`,
      });
    } catch (err: unknown) {
      setQuotaError(err);
    }
  }

  const activeWorkspace = summaryQuery.data?.workspace ?? workspace;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Billing &amp; Audit Credits
            </h1>
            {activeWorkspace && <PlanTierBadge tier={activeWorkspace.planTier} />}
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Purchase Stripe Test Mode audit credit packs. Credits are fulfilled exclusively via
            signature-verified, idempotent Stripe webhooks.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-right">
            <p className="text-[11px] font-semibold tracking-wide text-amber-800 uppercase">
              Available Balance
            </p>
            <p className="inline-flex items-center gap-1.5 text-xl font-bold text-amber-950 tabular-nums">
              <Coins className="h-5 w-5 text-amber-600" aria-hidden="true" />
              {activeWorkspace?.auditCredits ?? 0}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleRefreshBalance()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Checkout return banner */}
      {checkoutReturnStatus === 'success' && (
        <div
          role="status"
          className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-950"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div>
                <h2 className="text-sm font-bold">Stripe Checkout Return Received</h2>
                {sessionStatusQuery.isLoading ? (
                  <p className="mt-1 text-xs text-emerald-800">
                    Verifying checkout session ownership and payment status...
                  </p>
                ) : sessionStatusQuery.isError ? (
                  <p className="mt-1 text-xs text-rose-700">
                    Unable to verify session {checkoutSessionId}. Credits will still appear once
                    Stripe delivers the signed webhook.
                  </p>
                ) : sessionStatusQuery.data ? (
                  <div className="mt-1 space-y-1 text-xs text-emerald-900">
                    <p>
                      Session <span className="font-mono">{sessionStatusQuery.data.sessionId}</span>{' '}
                      · Payment status: <strong>{sessionStatusQuery.data.paymentStatus}</strong>
                      {sessionStatusQuery.data.packId
                        ? ` · Pack: ${sessionStatusQuery.data.packId}`
                        : ''}
                    </p>
                    <p>{sessionStatusQuery.data.note}</p>
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-emerald-900">
                    Stripe checkout completed. Credits are granted automatically once the signed
                    webhook is processed.
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSearchParams({})}
              className="shrink-0 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {checkoutReturnStatus === 'cancelled' && (
        <div
          role="status"
          className="flex items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"
        >
          <span>Stripe Checkout was cancelled. No charges were made and no credits changed.</span>
          <button
            type="button"
            onClick={() => setSearchParams({})}
            className="rounded-lg border border-amber-300 bg-white px-3 py-1 text-xs font-semibold text-amber-900"
          >
            Dismiss
          </button>
        </div>
      )}

      {summaryQuery.isError && (
        <ErrorAlert
          error={summaryQuery.error}
          title="Could not load billing summary"
          onRetry={() => void summaryQuery.refetch()}
        />
      )}

      {checkoutError !== null && (
        <ErrorAlert error={checkoutError} title="Unable to initiate Stripe Checkout" />
      )}

      {/* Credit Pack Cards */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-slate-900">Audit Credit Packs (Stripe Test Mode)</h2>
          {summaryQuery.data && (
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${
                summaryQuery.data.stripeConfigured
                  ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                  : 'bg-amber-50 text-amber-800 ring-amber-200'
              }`}
            >
              {summaryQuery.data.stripeConfigured
                ? 'Stripe Test Mode Configured'
                : 'Stripe Test Key Not Set in backend/.env'}
            </span>
          )}
        </div>

        {summaryQuery.isLoading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Loading credit pack catalog...
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {(summaryQuery.data?.creditPacks ?? []).map((pack) => (
              <div
                key={pack.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition hover:border-indigo-300"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-bold text-slate-900">{pack.name}</h3>
                    <PlanTierBadge tier={pack.planTier} />
                  </div>
                  <p className="mt-2 text-sm text-slate-600">{pack.description}</p>
                  <div className="mt-4 flex items-baseline gap-1">
                    <span className="text-3xl font-bold text-slate-900 tabular-nums">
                      {formatUsdCents(pack.amountCents, pack.currency)}
                    </span>
                    <span className="text-xs font-medium text-slate-500">one-time test pack</span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-indigo-700">
                    +{pack.credits} live audit credits
                  </p>
                </div>

                <button
                  type="button"
                  disabled={launchingPackId !== null}
                  onClick={() => void handleStartCheckout(pack.id)}
                  className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-60"
                >
                  <CreditCard className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {launchingPackId === pack.id ? 'Creating Session...' : 'Purchase via Stripe'}
                  </span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ADMIN-Only Billing Console */}
      <Can roles={['ADMIN']}>
        <section
          aria-label="Admin billing console"
          className="rounded-2xl border border-slate-200 bg-white shadow-xs"
        >
          <div className="border-b border-slate-200 px-6 py-4">
            <div className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-violet-600" aria-hidden="true" />
              <h2 className="text-lg font-bold text-slate-900">ADMIN Billing Console</h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Inspect signature-verified Stripe webhook audit logs, review workspace credit
              transactions, or apply manual quota overrides.
            </p>
          </div>

          <div className="flex flex-wrap border-b border-slate-200 bg-slate-50 px-6">
            <button
              type="button"
              onClick={() => setAdminTab('webhooks')}
              className={`inline-flex items-center gap-1.5 border-b-2 px-4 py-3 text-sm font-semibold ${
                adminTab === 'webhooks'
                  ? 'border-violet-600 text-violet-700'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Webhook className="h-4 w-4" aria-hidden="true" />
              <span>Webhook Audit Logs</span>
            </button>
            <button
              type="button"
              onClick={() => setAdminTab('transactions')}
              className={`inline-flex items-center gap-1.5 border-b-2 px-4 py-3 text-sm font-semibold ${
                adminTab === 'transactions'
                  ? 'border-violet-600 text-violet-700'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Coins className="h-4 w-4" aria-hidden="true" />
              <span>Credit Ledger</span>
            </button>
            <button
              type="button"
              onClick={() => setAdminTab('quota')}
              className={`inline-flex items-center gap-1.5 border-b-2 px-4 py-3 text-sm font-semibold ${
                adminTab === 'quota'
                  ? 'border-violet-600 text-violet-700'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Sliders className="h-4 w-4" aria-hidden="true" />
              <span>Quota Override</span>
            </button>
          </div>

          <div className="p-6">
            {adminTab === 'webhooks' && (
              <div className="space-y-4">
                {webhooksQuery.isError && (
                  <ErrorAlert error={webhooksQuery.error} title="Unable to load webhook logs" />
                )}
                {webhooksQuery.isLoading ? (
                  <p className="text-sm text-slate-500">Loading webhook audit logs...</p>
                ) : !webhooksQuery.data || webhooksQuery.data.data.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    No Stripe webhook events recorded for this workspace yet.
                  </p>
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                        <thead className="bg-slate-50 font-semibold text-slate-500 uppercase">
                          <tr>
                            <th className="px-4 py-2.5">External Event ID</th>
                            <th className="px-4 py-2.5">Type</th>
                            <th className="px-4 py-2.5">Status</th>
                            <th className="px-4 py-2.5">Amount</th>
                            <th className="px-4 py-2.5">Credits Added</th>
                            <th className="px-4 py-2.5">Processed At</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white">
                          {webhooksQuery.data.data.map((ev) => (
                            <tr key={ev.id}>
                              <td className="px-4 py-3 font-mono text-slate-900">
                                {ev.externalEventId}
                              </td>
                              <td className="px-4 py-3 font-mono text-slate-700">{ev.eventType}</td>
                              <td className="px-4 py-3">
                                <WebhookStatusBadge status={ev.status} />
                              </td>
                              <td className="px-4 py-3 tabular-nums">
                                {formatUsdCents(ev.amount, ev.currency)}
                              </td>
                              <td className="px-4 py-3 font-semibold text-emerald-700 tabular-nums">
                                +{ev.creditsAdded}
                              </td>
                              <td className="px-4 py-3 text-slate-500">
                                {new Date(ev.processedAt).toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {webhooksQuery.data.meta.totalPages > 1 && (
                      <div className="flex items-center justify-between pt-2 text-xs text-slate-600">
                        <span>
                          Page {webhooksQuery.data.meta.page} of{' '}
                          {webhooksQuery.data.meta.totalPages}
                        </span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={webhookPage <= 1}
                            onClick={() => setWebhookPage((p) => Math.max(1, p - 1))}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 font-semibold disabled:opacity-50"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" /> Prev
                          </button>
                          <button
                            type="button"
                            disabled={webhookPage >= webhooksQuery.data.meta.totalPages}
                            onClick={() => setWebhookPage((p) => p + 1)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 font-semibold disabled:opacity-50"
                          >
                            Next <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {adminTab === 'transactions' && (
              <div className="space-y-4">
                {transactionsQuery.isError && (
                  <ErrorAlert
                    error={transactionsQuery.error}
                    title="Unable to load credit transactions"
                  />
                )}
                {transactionsQuery.isLoading ? (
                  <p className="text-sm text-slate-500">Loading credit ledger...</p>
                ) : !transactionsQuery.data || transactionsQuery.data.data.length === 0 ? (
                  <p className="text-sm text-slate-500">No credit transactions recorded yet.</p>
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                        <thead className="bg-slate-50 font-semibold text-slate-500 uppercase">
                          <tr>
                            <th className="px-4 py-2.5">Delta</th>
                            <th className="px-4 py-2.5">Reason</th>
                            <th className="px-4 py-2.5">Reference</th>
                            <th className="px-4 py-2.5">Timestamp</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white">
                          {transactionsQuery.data.data.map((tx) => (
                            <tr key={tx.id}>
                              <td
                                className={`px-4 py-3 font-bold tabular-nums ${
                                  tx.delta >= 0 ? 'text-emerald-700' : 'text-rose-700'
                                }`}
                              >
                                {tx.delta >= 0 ? `+${tx.delta}` : tx.delta}
                              </td>
                              <td className="px-4 py-3">
                                <TransactionReasonLabel reason={tx.reason} />
                              </td>
                              <td className="px-4 py-3 font-mono text-slate-600">
                                {tx.referenceId ?? '—'}
                              </td>
                              <td className="px-4 py-3 text-slate-500">
                                {new Date(tx.createdAt).toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {transactionsQuery.data.meta.totalPages > 1 && (
                      <div className="flex items-center justify-between pt-2 text-xs text-slate-600">
                        <span>
                          Page {transactionsQuery.data.meta.page} of{' '}
                          {transactionsQuery.data.meta.totalPages}
                        </span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={txPage <= 1}
                            onClick={() => setTxPage((p) => Math.max(1, p - 1))}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 font-semibold disabled:opacity-50"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" /> Prev
                          </button>
                          <button
                            type="button"
                            disabled={txPage >= transactionsQuery.data.meta.totalPages}
                            onClick={() => setTxPage((p) => p + 1)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 font-semibold disabled:opacity-50"
                          >
                            Next <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {adminTab === 'quota' && (
              <form onSubmit={(e) => void handleQuotaSubmit(e)} className="max-w-lg space-y-4">
                {quotaError !== null && (
                  <ErrorAlert error={quotaError} title="Quota override failed" />
                )}

                <div>
                  <label
                    htmlFor="quota-credits"
                    className="block text-sm font-medium text-slate-700"
                  >
                    New workspace audit credits (0 – 100,000)
                  </label>
                  <input
                    id="quota-credits"
                    type="number"
                    required
                    min={0}
                    max={100000}
                    value={quotaCredits}
                    onChange={(e) => setQuotaCredits(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-violet-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="quota-tier" className="block text-sm font-medium text-slate-700">
                    Plan tier override <span className="text-slate-400">(optional)</span>
                  </label>
                  <select
                    id="quota-tier"
                    value={quotaPlanTier}
                    onChange={(e) => setQuotaPlanTier(e.target.value as '' | PlanTier)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-violet-500 focus:outline-none"
                  >
                    <option value="">Keep current ({activeWorkspace?.planTier ?? 'STARTER'})</option>
                    <option value="STARTER">STARTER</option>
                    <option value="PRO">PRO</option>
                    <option value="ENTERPRISE">ENTERPRISE</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="quota-note" className="block text-sm font-medium text-slate-700">
                    Audit ledger note <span className="text-slate-400">(optional)</span>
                  </label>
                  <input
                    id="quota-note"
                    type="text"
                    maxLength={200}
                    value={quotaNote}
                    onChange={(e) => setQuotaNote(e.target.value)}
                    placeholder="Enterprise onboarding bonus"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-violet-500 focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={overrideQuota.isPending}
                  className="rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-60"
                >
                  {overrideQuota.isPending ? 'Applying Override...' : 'Apply Quota Override'}
                </button>
              </form>
            )}
          </div>
        </section>
      </Can>
    </div>
  );
}

