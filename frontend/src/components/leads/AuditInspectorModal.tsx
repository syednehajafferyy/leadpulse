import { ChevronDown, ChevronUp, X } from 'lucide-react';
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
  return (
    <div>
      <div className="flex items-center justify-between text-xs text-neutral-700">
        <span>{label}</span>
        <span className="font-medium text-black tabular-nums">{value}/100</span>
      </div>
      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-neutral-200">
        <div
          className="h-full rounded-full bg-black transition-all"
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
        title: result.fromCache ? 'Audit served from Redis cache' : 'Audit completed',
        description: `${result.domain} · ${result.opportunityScore}/100 · ${result.creditCharged} credit used`,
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
        description: `${receipt.recipientEmail} · Status: CONTACTED`,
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-neutral-300 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-neutral-200 px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="audit-inspector-title" className="truncate text-base font-semibold text-black">
                {currentLead.companyName}
              </h2>
              <LeadStatusBadge status={currentLead.status} />
              <ScoreBadge score={currentLead.score} />
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-neutral-500">
              <span className="font-mono">{currentLead.domain}</span>
              <span>{currentLead.contactEmail}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-neutral-500 hover:bg-neutral-100 hover:text-black"
            aria-label="Close audit inspector"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-neutral-200 bg-neutral-50 px-5">
          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`border-b-2 px-4 py-2.5 text-xs font-medium transition ${
              activeTab === 'audit'
                ? 'border-black text-black'
                : 'border-transparent text-neutral-500 hover:text-black'
            }`}
          >
            Audit Inspector
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('outreach')}
            className={`border-b-2 px-4 py-2.5 text-xs font-medium transition ${
              activeTab === 'outreach'
                ? 'border-black text-black'
                : 'border-transparent text-neutral-500 hover:text-black'
            }`}
          >
            Email Outreach
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {detailQuery.isError && (
            <ErrorAlert error={detailQuery.error} title="Failed to load audit history" />
          )}

          {activeTab === 'audit' ? (
            <>
              {/* Controls */}
              <div className="flex flex-col gap-3 rounded-md border border-neutral-200 bg-neutral-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-neutral-700">
                    SSL/HTTP + PageSpeed Insights (24h Redis cache: 0 credits on hit)
                  </p>
                  <Can roles={['ADMIN', 'MANAGER']}>
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-black">
                      <input
                        type="checkbox"
                        checked={forceRefresh}
                        onChange={(e) => setForceRefresh(e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-neutral-400 accent-black"
                      />
                      <span>Force Refresh (bypass 24h Redis cache)</span>
                    </label>
                  </Can>
                </div>

                <button
                  type="button"
                  disabled={runAudit.isPending}
                  onClick={() => void handleRunAudit()}
                  className="shrink-0 rounded-md bg-black px-4 py-2 text-xs font-medium text-white transition hover:bg-neutral-800 disabled:opacity-50"
                >
                  {runAudit.isPending ? 'Running Audit...' : 'Run API Audit'}
                </button>
              </div>

              {auditError !== null && (
                <ErrorAlert error={auditError} title="Audit execution failed" />
              )}

              {/* Execution summary */}
              {lastExecution && (
                <div
                  data-testid="audit-execution-banner"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-black bg-neutral-50 px-4 py-2.5 text-xs text-black"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <CacheOriginBadge
                      fromCache={lastExecution.fromCache}
                      durationMs={lastExecution.durationMs}
                    />
                    <span className="font-medium tabular-nums">
                      Score: {lastExecution.opportunityScore}/100
                    </span>
                  </div>
                  <div className="flex items-center gap-3 tabular-nums">
                    <span>
                      Credit charged: <strong>{lastExecution.creditCharged}</strong>
                    </span>
                    <span>
                      Remaining: <strong>{lastExecution.remainingCredits}</strong>
                    </span>
                  </div>
                </div>
              )}

              {/* Report details */}
              {activeReport ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <CacheOriginBadge fromCache={activeReport.fromCache} />
                      <span className="text-xs text-neutral-500">
                        {new Date(activeReport.executedAt).toLocaleString()}
                      </span>
                    </div>

                    {reports.length > 1 && (
                      <select
                        aria-label="Select historical audit report"
                        value={activeReport.id}
                        onChange={(e) => setSelectedReportId(e.target.value)}
                        className="rounded-md border border-neutral-300 bg-white px-2.5 py-1 text-xs text-black focus:border-black focus:outline-none"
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

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="space-y-3 rounded-md border border-neutral-200 p-4">
                      <h3 className="text-xs font-semibold text-neutral-500 uppercase">
                        PageSpeed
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
                        <div className="grid grid-cols-2 gap-2 border-t border-neutral-200 pt-3 text-xs">
                          <div>
                            <span className="text-neutral-500">FCP</span>{' '}
                            <span className="font-mono font-medium text-black">
                              {parsedPayload.fcp ?? '—'}
                            </span>
                          </div>
                          <div>
                            <span className="text-neutral-500">LCP</span>{' '}
                            <span className="font-mono font-medium text-black">
                              {parsedPayload.lcp ?? '—'}
                            </span>
                          </div>
                          <div>
                            <span className="text-neutral-500">CLS</span>{' '}
                            <span className="font-mono font-medium text-black">
                              {parsedPayload.cls ?? '—'}
                            </span>
                          </div>
                          <div>
                            <span className="text-neutral-500">TBT</span>{' '}
                            <span className="font-mono font-medium text-black">
                              {parsedPayload.tbt ?? '—'}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="space-y-3 rounded-md border border-neutral-200 p-4">
                      <h3 className="text-xs font-semibold text-neutral-500 uppercase">
                        SSL &amp; HTTP
                      </h3>
                      <div>
                        <span
                          className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium uppercase ${
                            activeReport.sslValid
                              ? 'border-black bg-black text-white'
                              : 'border-black bg-white text-black underline'
                          }`}
                        >
                          {activeReport.sslValid ? 'SSL Valid' : 'SSL Invalid'}
                        </span>
                      </div>

                      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                        <div>
                          <dt className="text-neutral-500">HTTP Status</dt>
                          <dd className="font-mono font-medium text-black">
                            {activeReport.httpStatus ?? 'N/A'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-neutral-500">Latency</dt>
                          <dd className="font-mono font-medium text-black">
                            {activeReport.responseTimeMs} ms
                          </dd>
                        </div>
                        {parsedPayload.sslProtocol && (
                          <div>
                            <dt className="text-neutral-500">TLS</dt>
                            <dd className="font-mono text-black">{parsedPayload.sslProtocol}</dd>
                          </div>
                        )}
                        {parsedPayload.sslDaysRemaining !== null && (
                          <div>
                            <dt className="text-neutral-500">Cert Expiry</dt>
                            <dd className="text-black">{parsedPayload.sslDaysRemaining} days</dd>
                          </div>
                        )}
                      </dl>

                      {parsedPayload.sslIssuer && (
                        <p className="text-xs text-neutral-600">Issuer: {parsedPayload.sslIssuer}</p>
                      )}
                      {parsedPayload.sslError && (
                        <p className="text-xs text-black">SSL Error: {parsedPayload.sslError}</p>
                      )}
                      {parsedPayload.httpError && (
                        <p className="text-xs text-black">HTTP Error: {parsedPayload.httpError}</p>
                      )}
                    </div>
                  </div>

                  {activeReport.rawPayload && (
                    <div className="rounded-md border border-neutral-200">
                      <button
                        type="button"
                        onClick={() => setShowRawJson((prev) => !prev)}
                        className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-medium text-black hover:bg-neutral-50"
                      >
                        <span>Raw JSON Payload</span>
                        {showRawJson ? (
                          <ChevronUp className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                      {showRawJson && (
                        <pre className="max-h-64 overflow-auto border-t border-neutral-200 bg-neutral-50 p-4 font-mono text-xs text-black">
                          {JSON.stringify(activeReport.rawPayload, null, 2)}
                        </pre>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-md border border-dashed border-neutral-300 p-8 text-center">
                  <p className="text-sm text-neutral-600">
                    No audit report recorded for {currentLead.domain}.
                  </p>
                </div>
              )}
            </>
          ) : (
            /* Outreach tab */
            <div className="space-y-4">
              {!activeReport ? (
                <div className="rounded-md border border-neutral-300 bg-neutral-50 p-4 text-xs text-black">
                  Run an audit before sending an outreach email.{' '}
                  <button
                    type="button"
                    onClick={() => setActiveTab('audit')}
                    className="font-medium underline underline-offset-2"
                  >
                    Open Audit Inspector
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-4 rounded-md border border-neutral-200 bg-neutral-50 px-4 py-3 text-xs text-neutral-700 tabular-nums">
                  <span>
                    Perf <strong className="text-black">{activeReport.performanceScore}/100</strong>
                  </span>
                  <span>
                    SEO <strong className="text-black">{activeReport.seoScore}/100</strong>
                  </span>
                  <span>
                    SSL <strong className="text-black">{activeReport.sslValid ? 'Valid' : 'Invalid'}</strong>
                  </span>
                  <span>
                    Latency <strong className="text-black">{activeReport.responseTimeMs} ms</strong>
                  </span>
                  <span>
                    Score <strong className="text-black">{currentLead.score}/100</strong>
                  </span>
                </div>
              )}

              {emailError !== null && (
                <ErrorAlert error={emailError} title="Outreach email delivery failed" />
              )}

              {emailReceipt && (
                <div
                  role="status"
                  className="space-y-1 rounded-md border border-black bg-neutral-50 p-4 text-xs text-black"
                >
                  <p className="font-semibold">Branded HTML audit email delivered</p>
                  <p>
                    To: <strong>{emailReceipt.recipientEmail}</strong> · {emailReceipt.subject}
                  </p>
                  <p className="font-mono text-neutral-600">Message ID: {emailReceipt.messageId}</p>
                  {emailReceipt.previewUrl && (
                    <a
                      href={emailReceipt.previewUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block font-medium text-black underline underline-offset-2"
                    >
                      Open SMTP Preview URL
                    </a>
                  )}
                </div>
              )}

              <form onSubmit={(e) => void handleSendEmail(e)} className="space-y-4">
                <div>
                  <label
                    htmlFor="outreach-recipient"
                    className="block text-xs font-medium text-neutral-700"
                  >
                    Recipient email
                  </label>
                  <input
                    id="outreach-recipient"
                    type="email"
                    required
                    value={recipientEmail}
                    onChange={(e) => setRecipientEmail(e.target.value)}
                    className="mt-1.5 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-black focus:border-black focus:ring-1 focus:ring-black focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="outreach-message"
                    className="block text-xs font-medium text-neutral-700"
                  >
                    Custom note <span className="text-neutral-400">(optional, max 500 chars)</span>
                  </label>
                  <textarea
                    id="outreach-message"
                    rows={3}
                    maxLength={500}
                    value={customMessage}
                    onChange={(e) => setCustomMessage(e.target.value)}
                    placeholder="Optional note included in the audit email..."
                    className="mt-1.5 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-black focus:border-black focus:ring-1 focus:ring-black focus:outline-none"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={sendEmail.isPending || !activeReport}
                    className="rounded-md bg-black px-4 py-2 text-xs font-medium text-white transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {sendEmail.isPending ? 'Sending...' : 'Send Outreach Email'}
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
