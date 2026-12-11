import { ChevronLeft, ChevronRight } from 'lucide-react';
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

  const [adminTab, setAdminTab] = useState<'webhooks' | 'transactions' | 'quota'>('webhooks');
  const [webhookPage, setWebhookPage] = useState(1);
  const [txPage, setTxPage] = useState(1);

  const webhooksQuery = useWebhookLogs(webhookPage, 10, isAdmin && adminTab === 'webhooks');
  const transactionsQuery = useCreditTransactions(txPage, 10, isAdmin && adminTab === 'transactions');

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
        title: 'Opening Stripe Checkout',
        description: result.pack.name,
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
    pushToast({ variant: 'info', title: 'Credit balance refreshed' });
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
        title: 'Quota updated',
        description: `${updated.auditCredits} credits (${updated.planTier})`,
      });
    } catch (err: unknown) {
      setQuotaError(err);
    }
  }

  const activeWorkspace = summaryQuery.data?.workspace ?? workspace;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <h1 className="text-xl font-semibold tracking-tight text-black">Billing</h1>
          {activeWorkspace && <PlanTierBadge tier={activeWorkspace.planTier} />}
        </div>

        <div className="flex items-center gap-2.5">
          <div className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-black tabular-nums">
            Balance: <strong>{activeWorkspace?.auditCredits ?? 0}</strong> credits
          </div>
          <button
            type="button"
            onClick={() => void handleRefreshBalance()}
            className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-black hover:bg-neutral-100"
          >
            Refresh
          </button>
        </div>
      </div>

      {/* Checkout return banner */}
      {checkoutReturnStatus === 'success' && (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-md border border-black bg-neutral-50 p-4 text-xs text-black sm:flex-row sm:items-start sm:justify-between"
        >
          <div className="space-y-1">
            <p className="font-semibold">Stripe Checkout Completed</p>
            {sessionStatusQuery.isLoading ? (
              <p className="text-neutral-600">Verifying checkout session...</p>
            ) : sessionStatusQuery.isError ? (
              <p className="text-neutral-700">
                Could not verify session {checkoutSessionId}. Credits are applied automatically upon
                signed Stripe webhook delivery.
              </p>
            ) : sessionStatusQuery.data ? (
              <>
                <p>
                  Session <span className="font-mono">{sessionStatusQuery.data.sessionId}</span> ·{' '}
                  <strong>{sessionStatusQuery.data.paymentStatus}</strong>
                  {sessionStatusQuery.data.packId ? ` · ${sessionStatusQuery.data.packId}` : ''}
                </p>
                <p className="text-neutral-600">{sessionStatusQuery.data.note}</p>
              </>
            ) : (
              <p className="text-neutral-600">
                Credits are fulfilled automatically via signed Stripe webhook.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSearchParams({})}
            className="shrink-0 rounded-md border border-neutral-300 bg-white px-3 py-1 text-xs font-medium text-black hover:bg-neutral-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {checkoutReturnStatus === 'cancelled' && (
        <div
          role="status"
          className="flex items-center justify-between gap-4 rounded-md border border-neutral-300 bg-neutral-50 p-3.5 text-xs text-black"
        >
          <span>Checkout cancelled. No charges were made.</span>
          <button
            type="button"
            onClick={() => setSearchParams({})}
            className="rounded-md border border-neutral-300 bg-white px-3 py-1 text-xs font-medium text-black hover:bg-neutral-100"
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

      {/* Credit Packs */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-black">Credit Packs</h2>
          {summaryQuery.data && (
            <span className="rounded border border-neutral-300 bg-white px-2 py-0.5 text-[11px] font-medium text-neutral-700">
              {summaryQuery.data.stripeConfigured
                ? 'Stripe Test Mode Ready'
                : 'Stripe Test Key Not Configured'}
            </span>
          )}
        </div>

        {summaryQuery.isLoading ? (
          <div className="rounded-lg border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-500">
            Loading credit packs...
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {(summaryQuery.data?.creditPacks ?? []).map((pack) => (
              <div
                key={pack.id}
                className="flex flex-col justify-between rounded-lg border border-neutral-200 bg-white p-5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-black">{pack.name}</h3>
                    <PlanTierBadge tier={pack.planTier} />
                  </div>
                  <p className="mt-3 text-2xl font-semibold text-black tabular-nums">
                    {formatUsdCents(pack.amountCents, pack.currency)}
                  </p>
                  <p className="mt-1 text-xs font-medium text-neutral-700 tabular-nums">
                    +{pack.credits} audit credits
                  </p>
                </div>

                <button
                  type="button"
                  disabled={launchingPackId !== null}
                  onClick={() => void handleStartCheckout(pack.id)}
                  className="mt-5 w-full rounded-md bg-black px-4 py-2 text-xs font-medium text-white transition hover:bg-neutral-800 disabled:opacity-50"
                >
                  {launchingPackId === pack.id ? 'Creating Session...' : 'Purchase via Stripe'}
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
          className="overflow-hidden rounded-lg border border-neutral-200 bg-white"
        >
          <div className="border-b border-neutral-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-black">ADMIN Billing Console</h2>
          </div>

          <div className="flex flex-wrap border-b border-neutral-200 bg-neutral-50 px-5">
            <button
              type="button"
              onClick={() => setAdminTab('webhooks')}
              className={`border-b-2 px-4 py-2.5 text-xs font-medium ${
                adminTab === 'webhooks'
                  ? 'border-black text-black'
                  : 'border-transparent text-neutral-500 hover:text-black'
              }`}
            >
              Webhook Audit Logs
            </button>
            <button
              type="button"
              onClick={() => setAdminTab('transactions')}
              className={`border-b-2 px-4 py-2.5 text-xs font-medium ${
                adminTab === 'transactions'
                  ? 'border-black text-black'
                  : 'border-transparent text-neutral-500 hover:text-black'
              }`}
            >
              Credit Ledger
            </button>
            <button
              type="button"
              onClick={() => setAdminTab('quota')}
              className={`border-b-2 px-4 py-2.5 text-xs font-medium ${
                adminTab === 'quota'
                  ? 'border-black text-black'
                  : 'border-transparent text-neutral-500 hover:text-black'
              }`}
            >
              Quota Override
            </button>
          </div>

          <div className="p-5">
            {adminTab === 'webhooks' && (
              <div className="space-y-4">
                {webhooksQuery.isError && (
                  <ErrorAlert error={webhooksQuery.error} title="Unable to load webhook logs" />
                )}
                {webhooksQuery.isLoading ? (
                  <p className="text-sm text-neutral-500">Loading webhook logs...</p>
                ) : !webhooksQuery.data || webhooksQuery.data.data.length === 0 ? (
                  <p className="text-sm text-neutral-500">No webhook events recorded.</p>
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-neutral-200 text-left text-xs">
                        <thead className="bg-neutral-50 font-medium text-neutral-500 uppercase">
                          <tr>
                            <th className="px-4 py-2.5">Event ID</th>
                            <th className="px-4 py-2.5">Type</th>
                            <th className="px-4 py-2.5">Status</th>
                            <th className="px-4 py-2.5">Amount</th>
                            <th className="px-4 py-2.5">Credits</th>
                            <th className="px-4 py-2.5">Processed</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-200 bg-white">
                          {webhooksQuery.data.data.map((ev) => (
                            <tr key={ev.id}>
                              <td className="px-4 py-3 font-mono text-black">
                                {ev.externalEventId}
                              </td>
                              <td className="px-4 py-3 font-mono text-neutral-700">
                                {ev.eventType}
                              </td>
                              <td className="px-4 py-3">
                                <WebhookStatusBadge status={ev.status} />
                              </td>
                              <td className="px-4 py-3 tabular-nums">
                                {formatUsdCents(ev.amount, ev.currency)}
                              </td>
                              <td className="px-4 py-3 font-medium text-black tabular-nums">
                                +{ev.creditsAdded}
                              </td>
                              <td className="px-4 py-3 text-neutral-500">
                                {new Date(ev.processedAt).toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {webhooksQuery.data.meta.totalPages > 1 && (
                      <div className="flex items-center justify-between pt-2 text-xs text-neutral-600">
                        <span>
                          Page {webhooksQuery.data.meta.page} of{' '}
                          {webhooksQuery.data.meta.totalPages}
                        </span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={webhookPage <= 1}
                            onClick={() => setWebhookPage((p) => Math.max(1, p - 1))}
                            className="inline-flex items-center gap-1 rounded-md border border-neutral-300 px-2.5 py-1 font-medium text-black disabled:opacity-40"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" /> Prev
                          </button>
                          <button
                            type="button"
                            disabled={webhookPage >= webhooksQuery.data.meta.totalPages}
                            onClick={() => setWebhookPage((p) => p + 1)}
                            className="inline-flex items-center gap-1 rounded-md border border-neutral-300 px-2.5 py-1 font-medium text-black disabled:opacity-40"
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
                  <p className="text-sm text-neutral-500">Loading credit ledger...</p>
                ) : !transactionsQuery.data || transactionsQuery.data.data.length === 0 ? (
                  <p className="text-sm text-neutral-500">No credit transactions recorded.</p>
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-neutral-200 text-left text-xs">
                        <thead className="bg-neutral-50 font-medium text-neutral-500 uppercase">
                          <tr>
                            <th className="px-4 py-2.5">Delta</th>
                            <th className="px-4 py-2.5">Reason</th>
                            <th className="px-4 py-2.5">Reference</th>
                            <th className="px-4 py-2.5">Timestamp</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-200 bg-white">
                          {transactionsQuery.data.data.map((tx) => (
                            <tr key={tx.id}>
                              <td className="px-4 py-3 font-semibold text-black tabular-nums">
                                {tx.delta >= 0 ? `+${tx.delta}` : tx.delta}
                              </td>
                              <td className="px-4 py-3">
                                <TransactionReasonLabel reason={tx.reason} />
                              </td>
                              <td className="px-4 py-3 font-mono text-neutral-600">
                                {tx.referenceId ?? '—'}
                              </td>
                              <td className="px-4 py-3 text-neutral-500">
                                {new Date(tx.createdAt).toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {transactionsQuery.data.meta.totalPages > 1 && (
                      <div className="flex items-center justify-between pt-2 text-xs text-neutral-600">
                        <span>
                          Page {transactionsQuery.data.meta.page} of{' '}
                          {transactionsQuery.data.meta.totalPages}
                        </span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={txPage <= 1}
                            onClick={() => setTxPage((p) => Math.max(1, p - 1))}
                            className="inline-flex items-center gap-1 rounded-md border border-neutral-300 px-2.5 py-1 font-medium text-black disabled:opacity-40"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" /> Prev
                          </button>
                          <button
                            type="button"
                            disabled={txPage >= transactionsQuery.data.meta.totalPages}
                            onClick={() => setTxPage((p) => p + 1)}
                            className="inline-flex items-center gap-1 rounded-md border border-neutral-300 px-2.5 py-1 font-medium text-black disabled:opacity-40"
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
              <form onSubmit={(e) => void handleQuotaSubmit(e)} className="max-w-md space-y-4">
                {quotaError !== null && (
                  <ErrorAlert error={quotaError} title="Quota override failed" />
                )}

                <div>
                  <label
                    htmlFor="quota-credits"
                    className="block text-xs font-medium text-neutral-700"
                  >
                    Audit credits (0 – 100,000)
                  </label>
                  <input
                    id="quota-credits"
                    type="number"
                    required
                    min={0}
                    max={100000}
                    value={quotaCredits}
                    onChange={(e) => setQuotaCredits(e.target.value)}
                    className="mt-1.5 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-black focus:border-black focus:ring-1 focus:ring-black focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="quota-tier"
                    className="block text-xs font-medium text-neutral-700"
                  >
                    Plan tier <span className="text-neutral-400">(optional)</span>
                  </label>
                  <select
                    id="quota-tier"
                    value={quotaPlanTier}
                    onChange={(e) => setQuotaPlanTier(e.target.value as '' | PlanTier)}
                    className="mt-1.5 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-black focus:border-black focus:outline-none"
                  >
                    <option value="">Keep current ({activeWorkspace?.planTier ?? 'STARTER'})</option>
                    <option value="STARTER">STARTER</option>
                    <option value="PRO">PRO</option>
                    <option value="ENTERPRISE">ENTERPRISE</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="quota-note"
                    className="block text-xs font-medium text-neutral-700"
                  >
                    Note <span className="text-neutral-400">(optional)</span>
                  </label>
                  <input
                    id="quota-note"
                    type="text"
                    maxLength={200}
                    value={quotaNote}
                    onChange={(e) => setQuotaNote(e.target.value)}
                    placeholder="Manual adjustment reason"
                    className="mt-1.5 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-black focus:border-black focus:ring-1 focus:ring-black focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={overrideQuota.isPending}
                  className="rounded-md bg-black px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
                >
                  {overrideQuota.isPending ? 'Applying...' : 'Apply Quota Override'}
                </button>
              </form>
            )}
          </div>
        </section>
      </Can>
    </div>
  );
}
