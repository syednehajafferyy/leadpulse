import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Layers,
  Mail,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { Can } from '../components/guards/RoleGuard';
import { AuditInspectorModal } from '../components/leads/AuditInspectorModal';
import { BulkAuditModal } from '../components/leads/BulkAuditModal';
import { LeadFormModal } from '../components/leads/LeadFormModal';
import { CacheOriginBadge, LeadStatusBadge, ScoreBadge } from '../components/ui/Badges';
import { ErrorAlert } from '../components/ui/ErrorAlert';
import { useToast } from '../components/ui/ToastProvider';
import { useAuth } from '../context/AuthContext';
import { useDebounce } from '../hooks/useDebounce';
import {
  useDeleteLead,
  useLeadsList,
  useRunBulkAudit,
  useWorkspaceUsers,
} from '../hooks/useLeads';
import type {
  BulkAuditSummaryDto,
  LeadDto,
  LeadSortField,
  LeadStatus,
  SortOrder,
} from '../types/api';

const STATUS_OPTIONS: ReadonlyArray<{ readonly value: '' | LeadStatus; readonly label: string }> = [
  { value: '', label: 'All statuses' },
  { value: 'NEW', label: 'New' },
  { value: 'AUDITED', label: 'Audited' },
  { value: 'CONTACTED', label: 'Contacted' },
  { value: 'CONVERTED', label: 'Converted' },
];

const SORT_OPTIONS: ReadonlyArray<{ readonly value: LeadSortField; readonly label: string }> = [
  { value: 'createdAt', label: 'Newest created' },
  { value: 'score', label: 'Opportunity score' },
  { value: 'companyName', label: 'Company name' },
  { value: 'status', label: 'Pipeline status' },
  { value: 'updatedAt', label: 'Last updated' },
];

export function LeadsPage(): React.JSX.Element {
  const { user } = useAuth();
  const { pushToast } = useToast();

  const canManageLeads = user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const canDeleteLeads = user?.role === 'ADMIN';

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'' | LeadStatus>('');
  const [minScoreInput, setMinScoreInput] = useState('');
  const [assignedToFilter, setAssignedToFilter] = useState('');
  const [sortBy, setSortBy] = useState<LeadSortField>('createdAt');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');

  const debouncedSearch = useDebounce(search, 300);
  const parsedMinScore =
    minScoreInput.trim() === ''
      ? undefined
      : Math.max(0, Math.min(100, Number.parseInt(minScoreInput, 10)));

  const leadsQuery = useLeadsList({
    page,
    limit,
    ...(status ? { status } : {}),
    ...(parsedMinScore !== undefined && !Number.isNaN(parsedMinScore)
      ? { minScore: parsedMinScore }
      : {}),
    ...(debouncedSearch.trim() ? { search: debouncedSearch.trim() } : {}),
    ...(canManageLeads && assignedToFilter ? { assignedToId: assignedToFilter } : {}),
    sortBy,
    sortOrder,
  });

  const usersQuery = useWorkspaceUsers(canManageLeads);
  const deleteLead = useDeleteLead();
  const bulkAudit = useRunBulkAudit();

  // Modal states
  const [formState, setFormState] = useState<{
    readonly open: boolean;
    readonly mode: 'create' | 'edit';
    readonly lead: LeadDto | null;
  }>({ open: false, mode: 'create', lead: null });

  const [inspectorState, setInspectorState] = useState<{
    readonly lead: LeadDto | null;
    readonly tab: 'audit' | 'outreach';
  }>({ lead: null, tab: 'audit' });

  const [deleteTarget, setDeleteTarget] = useState<LeadDto | null>(null);

  // Bulk audit selection state (max 10 per backend schema)
  const [selectedLeadIds, setSelectedLeadIds] = useState<ReadonlyArray<string>>([]);
  const [bulkForceRefresh, setBulkForceRefresh] = useState(false);
  const [bulkSummary, setBulkSummary] = useState<BulkAuditSummaryDto | null>(null);
  const [bulkError, setBulkError] = useState<unknown>(null);

  const leads = leadsQuery.data?.data ?? [];
  const meta = leadsQuery.data?.meta;

  function toggleLeadSelection(leadId: string): void {
    setSelectedLeadIds((prev) => {
      if (prev.includes(leadId)) {
        return prev.filter((id) => id !== leadId);
      }
      if (prev.length >= 10) {
        pushToast({
          variant: 'info',
          title: 'Maximum 10 leads per bulk audit',
          description: 'Deselect a lead before selecting another.',
        });
        return prev;
      }
      return [...prev, leadId];
    });
  }

  function handleSelectPageLeads(): void {
    const visibleIds = leads.map((l) => l.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedLeadIds.includes(id));
    if (allSelected) {
      setSelectedLeadIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      const merged = Array.from(new Set([...selectedLeadIds, ...visibleIds])).slice(0, 10);
      setSelectedLeadIds(merged);
    }
  }

  async function handleRunBulkAudit(): Promise<void> {
    if (selectedLeadIds.length === 0) return;
    setBulkError(null);
    try {
      const summary = await bulkAudit.mutateAsync({
        leadIds: selectedLeadIds,
        forceRefresh: bulkForceRefresh,
      });
      setBulkSummary(summary);
      setSelectedLeadIds([]);
      pushToast({
        variant: summary.failed === 0 ? 'success' : 'info',
        title: 'Bulk audit completed',
        description: `${summary.succeeded}/${summary.total} leads audited (${summary.failed} failed).`,
      });
    } catch (err: unknown) {
      setBulkError(err);
    }
  }

  async function handleConfirmDelete(): Promise<void> {
    if (!deleteTarget) return;
    try {
      await deleteLead.mutateAsync(deleteTarget.id);
      setSelectedLeadIds((prev) => prev.filter((id) => id !== deleteTarget.id));
      pushToast({
        variant: 'success',
        title: 'Lead deleted',
        description: `${deleteTarget.companyName} and its audit history were removed.`,
      });
      setDeleteTarget(null);
    } catch (err: unknown) {
      pushToast({
        variant: 'error',
        title: 'Delete failed',
        description: err instanceof Error ? err.message : 'Unable to delete lead.',
      });
    }
  }

  return (
    <div className="space-y-5">
      {/* Page header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Leads &amp; Audits</h1>
          <p className="mt-1 text-sm text-slate-600">
            {user?.role === 'AGENT'
              ? 'View your assigned prospect leads, run single-domain API audits, and send outreach emails.'
              : 'Manage B2B prospects, run single or bulk domain audits, and dispatch branded HTML outreach.'}
          </p>
        </div>

        <Can roles={['ADMIN', 'MANAGER']}>
          <button
            type="button"
            onClick={() => setFormState({ open: true, mode: 'create', lead: null })}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Lead</span>
          </button>
        </Can>
      </div>

      {/* AGENT scope notice */}
      {user?.role === 'AGENT' && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900">
          <strong>Agent View:</strong> Showing only leads assigned to <strong>{user.name}</strong>.
          Lead creation, bulk audits, force-refresh cache bypass, deletion, and billing are
          restricted by workspace RBAC.
        </div>
      )}

      {/* Filter & Sort Controls */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <label htmlFor="leads-search" className="sr-only">
              Search leads
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="leads-search"
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search company, domain, or email..."
                className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="leads-status-filter" className="sr-only">
              Filter by status
            </label>
            <select
              id="leads-status-filter"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as '' | LeadStatus);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.label} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="leads-min-score" className="sr-only">
              Minimum score
            </label>
            <input
              id="leads-min-score"
              type="number"
              min={0}
              max={100}
              value={minScoreInput}
              onChange={(e) => {
                setMinScoreInput(e.target.value);
                setPage(1);
              }}
              placeholder="Min score (0-100)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="leads-sort-by" className="sr-only">
              Sort by
            </label>
            <select
              id="leads-sort-by"
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as LeadSortField);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  Sort: {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex gap-2">
            <select
              aria-label="Sort direction"
              value={sortOrder}
              onChange={(e) => {
                setSortOrder(e.target.value as SortOrder);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              <option value="desc">Desc</option>
              <option value="asc">Asc</option>
            </select>

            <select
              aria-label="Rows per page"
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value));
                setPage(1);
              }}
              className="w-24 rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              <option value={10}>10 / pg</option>
              <option value={20}>20 / pg</option>
              <option value={50}>50 / pg</option>
            </select>
          </div>
        </div>

        {canManageLeads && usersQuery.data && usersQuery.data.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3">
            <label htmlFor="leads-assignee-filter" className="text-xs font-medium text-slate-600">
              Filter by assignee:
            </label>
            <select
              id="leads-assignee-filter"
              value={assignedToFilter}
              onChange={(e) => {
                setAssignedToFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
            >
              <option value="">All team members</option>
              {usersQuery.data.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name} ({member.role})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Bulk Audit Toolbar (ADMIN / MANAGER only) */}
      <Can roles={['ADMIN', 'MANAGER']}>
        {selectedLeadIds.length > 0 && (
          <div className="flex flex-col gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm font-semibold text-indigo-950">
                {selectedLeadIds.length} lead{selectedLeadIds.length === 1 ? '' : 's'} selected (max
                10)
              </span>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-indigo-900">
                <input
                  type="checkbox"
                  checked={bulkForceRefresh}
                  onChange={(e) => setBulkForceRefresh(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-indigo-300 text-indigo-600"
                />
                <span>Force refresh</span>
              </label>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedLeadIds([])}
                className="rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={bulkAudit.isPending}
                onClick={() => void handleRunBulkAudit()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{bulkAudit.isPending ? 'Running Bulk Audit...' : 'Run Bulk Audit'}</span>
              </button>
            </div>
          </div>
        )}
      </Can>

      {bulkError !== null && <ErrorAlert error={bulkError} title="Bulk audit request failed" />}

      {leadsQuery.isError && (
        <ErrorAlert
          error={leadsQuery.error}
          title="Unable to load leads"
          onRetry={() => void leadsQuery.refetch()}
        />
      )}

      {/* Leads Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {leadsQuery.isLoading ? (
          <div className="p-10 text-center text-sm text-slate-500">Loading leads...</div>
        ) : leads.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-semibold text-slate-800">No leads match these filters</p>
            <p className="mt-1 text-xs text-slate-500">
              Try clearing your search query or adjusting the status/minimum score filters.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                <tr>
                  {canManageLeads && (
                    <th className="w-10 px-4 py-3">
                      <input
                        type="checkbox"
                        aria-label="Select visible leads for bulk audit"
                        checked={
                          leads.length > 0 &&
                          leads.every((lead) => selectedLeadIds.includes(lead.id))
                        }
                        onChange={handleSelectPageLeads}
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                      />
                    </th>
                  )}
                  <th className="px-4 py-3">Company &amp; Domain</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Score</th>
                  <th className="px-4 py-3">Latest Audit</th>
                  <th className="px-4 py-3">Assignee</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {leads.map((lead) => (
                  <tr key={lead.id} className="hover:bg-slate-50/70">
                    {canManageLeads && (
                      <td className="px-4 py-3.5">
                        <input
                          type="checkbox"
                          aria-label={`Select ${lead.companyName}`}
                          checked={selectedLeadIds.includes(lead.id)}
                          onChange={() => toggleLeadSelection(lead.id)}
                          className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                        />
                      </td>
                    )}
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-slate-900">{lead.companyName}</p>
                      <p className="font-mono text-xs text-slate-500">{lead.domain}</p>
                      <p className="text-xs text-slate-400">{lead.contactEmail}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <LeadStatusBadge status={lead.status} />
                    </td>
                    <td className="px-4 py-3.5">
                      <ScoreBadge score={lead.score} />
                    </td>
                    <td className="px-4 py-3.5">
                      {lead.latestAudit ? (
                        <div className="space-y-1">
                          <CacheOriginBadge fromCache={lead.latestAudit.fromCache} />
                          <p className="text-xs text-slate-500">
                            Perf {lead.latestAudit.performanceScore} · SEO{' '}
                            {lead.latestAudit.seoScore} ·{' '}
                            {lead.latestAudit.sslValid ? 'SSL OK' : 'SSL Issue'}
                          </p>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">Not audited</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600">
                      {lead.assignedTo ? lead.assignedTo.name : 'Unassigned'}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setInspectorState({ lead, tab: 'audit' })}
                          className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                        >
                          <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Audit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setInspectorState({ lead, tab: 'outreach' })}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          title="Send outreach email"
                        >
                          <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className="hidden sm:inline">Email</span>
                        </button>
                        {canManageLeads && (
                          <button
                            type="button"
                            onClick={() => setFormState({ open: true, mode: 'edit', lead })}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                            aria-label={`Edit ${lead.companyName}`}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                        {canDeleteLeads && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(lead)}
                            className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                            aria-label={`Delete ${lead.companyName}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination footer */}
        {meta && meta.total > 0 && (
          <div className="flex flex-col gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-slate-600">
              Page <strong>{meta.page}</strong> of <strong>{Math.max(1, meta.totalPages)}</strong> ·{' '}
              <strong>{meta.total}</strong> total lead{meta.total === 1 ? '' : 's'}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={meta.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                disabled={meta.page >= meta.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span>Next</span>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
      <LeadFormModal
        open={formState.open}
        mode={formState.mode}
        lead={formState.lead}
        users={usersQuery.data ?? []}
        onClose={() => setFormState({ open: false, mode: 'create', lead: null })}
      />

      <AuditInspectorModal
        lead={inspectorState.lead}
        initialTab={inspectorState.tab}
        onClose={() => setInspectorState({ lead: null, tab: 'audit' })}
      />

      <BulkAuditModal summary={bulkSummary} onClose={() => setBulkSummary(null)} />

      {/* Delete confirmation modal (ADMIN only) */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-lead-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 id="delete-lead-title" className="text-lg font-bold text-slate-900">
              Delete Lead?
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Permanently delete <strong>{deleteTarget.companyName}</strong> ({deleteTarget.domain})
              and all associated audit reports? This action cannot be undone.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteLead.isPending}
                onClick={() => void handleConfirmDelete()}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {deleteLead.isPending ? 'Deleting...' : 'Delete Lead'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

