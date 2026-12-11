import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Globe,
  Mail,
  Play,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useLeadDetail, useRunSingleAudit, useSendAuditEmail } from '../../hooks/useLeads';
import type {
  AuditExecutionResultDto,
  AuditReportSummaryDto,
  LeadDto,
  SendAuditEmailResultDto,
} from '../../types/api';
import { Can } from '../guards/RoleGuard';
import { CacheOriginBadge, LeadStatusBadge, ScoreBadge } from '../ui/Badges';
import { ErrorAlert } from '../ui/ErrorAlert';
import { useToast } from '../ui/ToastProvider';

export interface AuditInspectorModalProps {
  readonly lead: LeadDto | null;
  readonly initialTab?: 'audit' | 'outreach';
  readonly onClose: () => void;
}

interface ParsedPayloadDetails {
  readonly sslProtocol: string | null;
  readonly sslIssuer: string | null;
  readonly sslExpiresAt: string | null;
  readonly sslDaysRemaining: number | null;
  readonly sslError: string | null;
  readonly finalUrl: string | null;
  readonly httpError: string | null;
  readonly fcp: string | null;
  readonly lcp: string | null;
  readonly cls: string | null;
  readonly tbt: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(obj: Record<string, unknown> | null, key: string): string | null {
  if (!obj) return null;
  const val = obj[key];
  return typeof val === 'string' ? val : null;
}

function readNumber(obj: Record<string, unknown> | null, key: string): number | null {
  if (!obj) return null;
  const val = obj[key];
  return typeof val === 'number' ? val : null;
}

function parseRawAuditPayload(raw: Record<string, unknown> | null): ParsedPayloadDetails {
  if (!raw) {
    return {
      sslProtocol: null,
      sslIssuer: null,
      sslExpiresAt: null,
      sslDaysRemaining: null,
      sslError: null,
      finalUrl: null,
      httpError: null,
      fcp: null,
      lcp: null,
      cls: null,
      tbt: null,
    };
  }

  const tls = isRecord(raw.tls) ? raw.tls : null;
  const http = isRecord(raw.http) ? raw.http : null;
  const pageSpeed = isRecord(raw.pageSpeed) ? raw.pageSpeed : null;
  const cwv = pageSpeed && isRecord(pageSpeed.coreWebVitals) ? pageSpeed.coreWebVitals : null;

  return {
    sslProtocol: readString(tls, 'sslProtocol'),
    sslIssuer: readString(tls, 'sslIssuer'),
    sslExpiresAt: readString(tls, 'sslExpiresAt'),
    sslDaysRemaining: readNumber(tls, 'sslDaysRemaining'),
    sslError: readString(tls, 'sslError'),
    finalUrl: readString(http, 'finalUrl'),
    httpError: readString(http, 'httpError'),
    fcp: readString(cwv, 'fcp'),
    lcp: readString(cwv, 'lcp'),
    cls: readString(cwv, 'cls'),
    tbt: readString(cwv, 'tbt'),
  };
}

function ScoreProgressBar({
  label,
  value,
}: {
  readonly label: string;
  readonly value: number;
}): React.JSX.Element {
  const barColor =
    value >= 80 ? 'bg-emerald-500' : value >= 50 ? 'bg-amber-500' : 'bg-rose-500';
  return (
    <div>
      <div className="flex items-center justify-between text-xs font-medium text-slate-700">
        <span>{label}</span>
        <span className="font-semibold tabular-nums">{value}/100</span>
      </div>
      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full transition-all ${barColor}`}
          style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
        />
      </div>
    </div>
  );
}

export function AuditInspectorModal({
  lead,
  initialTab = 'audit',
  onClose,
}: AuditInspectorModalProps): React.JSX.Element | null {
  const { pushToast } = useToast();
  const detailQuery = useLeadDetail(lead?.id ?? null);
  const runAudit = useRunSingleAudit();
  const sendEmail = useSendAuditEmail();

  const [activeTab, setActiveTab] = useState<'audit' | 'outreach'>(initialTab);
  const [forceRefresh, setForceRefresh] = useState(false);
  const [showRawJson, setShowRawJson] = useState(false);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [lastExecution, setLastExecution] = useState<AuditExecutionResultDto | null>(null);
  const [auditError, setAuditError] = useState<unknown>(null);

  const [recipientEmail, setRecipientEmail] = useState('');
  const [customMessage, setCustomMessage] = useState('');
  const [emailReceipt, setEmailReceipt] = useState<SendAuditEmailResultDto | null>(null);
  const [emailError, setEmailError] = useState<unknown>(null);

  useEffect(() => {
    if (!lead) return;
    setActiveTab(initialTab);
    setForceRefresh(false);
    setShowRawJson(false);
    setSelectedReportId(null);
    setLastExecution(null);
    setAuditError(null);
    setRecipientEmail(lead.contactEmail);
    setCustomMessage('');
    setEmailReceipt(null);
    setEmailError(null);
  }, [lead, initialTab]);

  if (!lead) {
    return null;
  }

  const currentLead = detailQuery.data ?? lead;
  const reports: ReadonlyArray<AuditReportSummaryDto> =
    detailQuery.data?.auditReports ?? (lead.latestAudit ? [lead.latestAudit] : []);

  const activeReport: AuditReportSummaryDto | null =
    (selectedReportId ? reports.find((r) => r.id === selectedReportId) : null) ??
    lastExecution?.report ??
    reports[0] ??
    null;

  const parsedPayload = parseRawAuditPayload(activeReport?.rawPayload ?? null);

  async function handleRunAudit(): Promise<void> {
    if (!lead) return;
    setAuditError(null);
    try {
      const result = await runAudit.mutateAsync({
        leadId: lead.id,
        forceRefresh,
      });
      setLastExecution(result);
      setSelectedReportId(result.report.id);
      pushToast({
        variant: 'success',
        title: result.fromCache ? 'Audit served from Redis cache' : 'Live domain audit completed',
        description: `${result.domain} scored ${result.opportunityScore}/100 · ${result.creditCharged} credit used (${result.remainingCredits} left).`,
      });
    } catch (err: unknown) {
      setAuditError(err);
    }
  }

  async function handleSendEmail(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!lead) return;
    setEmailError(null);
    setEmailReceipt(null);

    try {
      const trimmedRecipient = recipientEmail.trim();
      const trimmedMessage = customMessage.trim();
      const receipt = await sendEmail.mutateAsync({
        leadId: lead.id,
        input: {
          ...(trimmedRecipient && trimmedRecipient !== currentLead.contactEmail
            ? { recipientEmail: trimmedRecipient }
            : {}),
          ...(trimmedMessage ? { customMessage: trimmedMessage } : {}),
        },
      });
      setEmailReceipt(receipt);
      pushToast({
        variant: 'success',
        title: 'Outreach email sent',
        description: `Delivered audit report to ${receipt.recipientEmail}. Lead status updated to CONTACTED.`,
      });
    } catch (err: unknown) {
      setEmailError(err);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="audit-inspector-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="audit-inspector-title" className="truncate text-lg font-bold text-slate-900">
                {currentLead.companyName}
              </h2>
              <LeadStatusBadge status={currentLead.status} />
              <ScoreBadge score={currentLead.score} />
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1 font-mono">
                <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                {currentLead.domain}
              </span>
              <span className="inline-flex items-center gap-1">
                <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                {currentLead.contactEmail}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close audit inspector"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-slate-200 bg-slate-50 px-6">
          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`border-b-2 px-4 py-3 text-sm font-semibold transition ${
              activeTab === 'audit'
                ? 'border-indigo-600 text-indigo-700'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Audit Inspector
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('outreach')}
            className={`border-b-2 px-4 py-3 text-sm font-semibold transition ${
              activeTab === 'outreach'
                ? 'border-indigo-600 text-indigo-700'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Email Outreach
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {detailQuery.isError && (
            <ErrorAlert error={detailQuery.error} title="Failed to load lead audit history" />
          )}

          {activeTab === 'audit' ? (
            <>
              {/* Audit execution controls */}
              <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    SSL/HTTP + Google PageSpeed Insights v5 Engine
                  </p>
                  <p className="text-xs text-slate-600">
                    24h Redis cache hits consume 0 credits. Live audits consume 1 credit (auto-refunded on 502).
                  </p>
                  <Can roles={['ADMIN', 'MANAGER']}>
                    <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={forceRefresh}
                        onChange={(e) => setForceRefresh(e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span>Force Refresh (bypass 24h Redis cache)</span>
                    </label>
                  </Can>
                </div>

                <button
                  type="button"
                  disabled={runAudit.isPending}
                  onClick={() => void handleRunAudit()}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-60"
                >
                  {runAudit.isPending ? (
                    <>
                      <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Running Audit...</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4" aria-hidden="true" />
                      <span>Run API Audit</span>
                    </>
                  )}
                </button>
              </div>

              {auditError !== null && (
                <ErrorAlert error={auditError} title="Audit execution failed" />
              )}

              {/* Live execution credit & cache summary */}
              {lastExecution && (
                <div
                  data-testid="audit-execution-banner"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs text-indigo-950"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <CacheOriginBadge
                      fromCache={lastExecution.fromCache}
                      durationMs={lastExecution.durationMs}
                    />
                    <span className="font-semibold">
                      Opportunity Score: {lastExecution.opportunityScore}/100
                    </span>
                  </div>
                  <div className="flex items-center gap-3 font-medium">
                    <span>
                      Credit charged: <strong>{lastExecution.creditCharged}</strong>
                    </span>
                    <span>
                      Remaining: <strong>{lastExecution.remainingCredits}</strong>
                    </span>
                  </div>
                </div>
              )}

              {/* Active Audit Report details */}
              {activeReport ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <CacheOriginBadge fromCache={activeReport.fromCache} />
                      <span className="text-xs text-slate-500">
                        Executed {new Date(activeReport.executedAt).toLocaleString()}
                      </span>
                    </div>

                    {reports.length > 1 && (
                      <select
                        aria-label="Select historical audit report"
                        value={activeReport.id}
                        onChange={(e) => setSelectedReportId(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
                      >
                        {reports.map((report, index) => (
                          <option key={report.id} value={report.id}>
                            #{reports.length - index} — {new Date(report.executedAt).toLocaleString()} (
                            {report.fromCache ? 'Cached' : 'Live'})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {/* Scores & SSL/HTTP grid */}
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="space-y-3 rounded-xl border border-slate-200 p-4">
                      <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                        Lighthouse Scores
                      </h3>
                      <ScoreProgressBar
                        label="Performance"
                        value={activeReport.performanceScore}
                      />
                      <ScoreProgressBar label="SEO" value={activeReport.seoScore} />
                      {(parsedPayload.fcp ||
                        parsedPayload.lcp ||
                        parsedPayload.cls ||
                        parsedPayload.tbt) && (
                        <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-xs">
                          <div>
                            <span className="text-slate-500">FCP:</span>{' '}
                            <span className="font-mono font-semibold text-slate-800">
                              {parsedPayload.fcp ?? '—'}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500">LCP:</span>{' '}
                            <span className="font-mono font-semibold text-slate-800">
                              {parsedPayload.lcp ?? '—'}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500">CLS:</span>{' '}
                            <span className="font-mono font-semibold text-slate-800">
                              {parsedPayload.cls ?? '—'}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500">TBT:</span>{' '}
                            <span className="font-mono font-semibold text-slate-800">
                              {parsedPayload.tbt ?? '—'}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="space-y-3 rounded-xl border border-slate-200 p-4">
                      <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                        SSL &amp; HTTP Health Probe
                      </h3>
                      <div className="flex items-center gap-2">
                        {activeReport.sslValid ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            SSL Certificate Valid
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 ring-1 ring-inset ring-rose-200">
                            <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                            SSL Invalid / Missing
                          </span>
                        )}
                      </div>

                      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                        <div>
                          <dt className="text-slate-500">HTTP Status</dt>
                          <dd className="font-mono font-semibold text-slate-900">
                            {activeReport.httpStatus ?? 'N/A'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Response Latency</dt>
                          <dd className="inline-flex items-center gap-1 font-mono font-semibold text-slate-900">
                            <Clock className="h-3 w-3 text-slate-400" aria-hidden="true" />
                            {activeReport.responseTimeMs} ms
                          </dd>
                        </div>
                        {parsedPayload.sslProtocol && (
                          <div>
                            <dt className="text-slate-500">TLS Protocol</dt>
                            <dd className="font-mono font-medium text-slate-800">
                              {parsedPayload.sslProtocol}
                            </dd>
                          </div>
                        )}
                        {parsedPayload.sslDaysRemaining !== null && (
                          <div>
                            <dt className="text-slate-500">Cert Expiry</dt>
                            <dd className="font-medium text-slate-800">
                              {parsedPayload.sslDaysRemaining} days left
                            </dd>
                          </div>
                        )}
                      </dl>

                      {parsedPayload.sslIssuer && (
                        <p className="text-xs text-slate-600">
                          Issuer: <span className="font-medium">{parsedPayload.sslIssuer}</span>
                        </p>
                      )}
                      {parsedPayload.sslError && (
                        <p className="text-xs text-rose-700">SSL Error: {parsedPayload.sslError}</p>
                      )}
                      {parsedPayload.httpError && (
                        <p className="text-xs text-rose-700">
                          HTTP Error: {parsedPayload.httpError}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Expandable Raw Payload */}
                  {activeReport.rawPayload && (
                    <div className="rounded-xl border border-slate-200">
                      <button
                        type="button"
                        onClick={() => setShowRawJson((prev) => !prev)}
                        className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <span>Raw Audit Report Payload (JSONB)</span>
                        {showRawJson ? (
                          <ChevronUp className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                      {showRawJson && (
                        <pre className="max-h-64 overflow-auto border-t border-slate-200 bg-slate-950 p-4 font-mono text-xs text-slate-100">
                          {JSON.stringify(activeReport.rawPayload, null, 2)}
                        </pre>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center">
                  <p className="text-sm font-semibold text-slate-700">
                    No audit report recorded yet for {currentLead.domain}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Click &ldquo;Run API Audit&rdquo; above to execute an SSL/HTTP probe and Google
                    PageSpeed Insights scan.
                  </p>
                </div>
              )}
            </>
          ) : (
            /* Outreach Email Tab */
            <div className="space-y-4">
              {!activeReport ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                  Run a domain audit first before dispatching a branded HTML outreach email.
                  <button
                    type="button"
                    onClick={() => setActiveTab('audit')}
                    className="ml-2 font-semibold underline"
                  >
                    Switch to Audit Inspector
                  </button>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
                  <p className="font-semibold text-slate-900">Audit Snapshot Included in Email</p>
                  <div className="mt-2 flex flex-wrap gap-4">
                    <span>
                      Performance: <strong>{activeReport.performanceScore}/100</strong>
                    </span>
                    <span>
                      SEO: <strong>{activeReport.seoScore}/100</strong>
                    </span>
                    <span>
                      SSL: <strong>{activeReport.sslValid ? 'Valid' : 'Invalid'}</strong>
                    </span>
                    <span>
                      Latency: <strong>{activeReport.responseTimeMs} ms</strong>
                    </span>
                    <span>
                      Opportunity: <strong>{currentLead.score}/100</strong>
                    </span>
                  </div>
                </div>
              )}

              {emailError !== null && (
                <ErrorAlert error={emailError} title="Outreach email delivery failed" />
              )}

              {emailReceipt && (
                <div
                  role="status"
                  className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
                >
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                    <div className="space-y-1">
                      <p className="font-semibold">Branded HTML audit email delivered</p>
                      <p className="text-xs">
                        To: <strong>{emailReceipt.recipientEmail}</strong> · Subject:{' '}
                        {emailReceipt.subject}
                      </p>
                      <p className="font-mono text-xs text-emerald-800">
                        Message ID: {emailReceipt.messageId}
                      </p>
                      {emailReceipt.previewUrl && (
                        <a
                          href={emailReceipt.previewUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 underline"
                        >
                          <span>Open SMTP Preview URL</span>
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <form onSubmit={(e) => void handleSendEmail(e)} className="space-y-4">
                <div>
                  <label
                    htmlFor="outreach-recipient"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Recipient email
                  </label>
                  <input
                    id="outreach-recipient"
                    type="email"
                    required
                    value={recipientEmail}
                    onChange={(e) => setRecipientEmail(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="outreach-message"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Custom intro note <span className="text-slate-400">(optional, max 500 chars)</span>
                  </label>
                  <textarea
                    id="outreach-message"
                    rows={3}
                    maxLength={500}
                    value={customMessage}
                    onChange={(e) => setCustomMessage(e.target.value)}
                    placeholder="Hi team — we ran a quick technical review of your website and found actionable performance and SEO gains..."
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-end">
                  <button
                    type="submit"
                    disabled={sendEmail.isPending || !activeReport}
                    className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span>{sendEmail.isPending ? 'Sending Email...' : 'Send Outreach Email'}</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

