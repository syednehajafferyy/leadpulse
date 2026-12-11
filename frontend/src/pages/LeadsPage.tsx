import { ChevronLeft, ChevronRight } from 'lucide-react';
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
  { value: 'createdAt', label: 'Created' },
  { value: 'score', label: 'Score' },
  { value: 'companyName', label: 'Company' },
  { value: 'status', label: 'Status' },
  { value: 'updatedAt', label: 'Updated' },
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
        });
        return prev;
      }
      return [...prev, leadId];
    });
  }

  function handleSelectPageLeads(): void {
    const visibleIds = leads.map((l) => l.id);
    const allSelected =
      visibleIds.length > 0 && visibleIds.every((id) => selectedLeadIds.includes(id));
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
        variant: 'success',
        title: 'Bulk audit completed',
        description: `${summary.succeeded}/${summary.total} succeeded`,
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
        description: deleteTarget.companyName,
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
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-xl font-semibold tracking-tight text-black">Leads &amp; Audits</h1>

        <Can roles={['ADMIN', 'MANAGER']}>
          <button
            type="button"
            onClick={() => setFormState({ open: true, mode: 'create', lead: null })}
            className="rounded-md bg-black px-3.5 py-2 text-xs font-medium text-white transition hover:bg-neutral-800"
          >
            Add Lead
          </button>
        </Can>
      </div>

      {/* AGENT scope notice */}
      {user?.role === 'AGENT' && (
        <div className="rounded-md border border-neutral-200 bg-neutral-50 px-4 py-2.5 text-xs text-neutral-700">
          <strong className="text-black">Agent View:</strong> Assigned leads only.
        </div>
      )}

      {/* Filter & Sort Bar */}
      <div className="rounded-lg border border-neutral-200 bg-white p-3.5">
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <label htmlFor="leads-search" className="sr-only">
              Search leads
            </label>
            <input
              id="leads-search"
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search company, domain, or email..."
              className="w-full rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm text-black focus:border-black focus:ring-1 focus:ring-black focus:outline-none"
            />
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
              className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-sm text-black focus:border-black focus:outline-none"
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
              placeholder="Min score"
              className="w-full rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm text-black focus:border-black focus:outline-none"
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
              className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-sm text-black focus:border-black focus:outline-none"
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
              className="w-full rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-sm text-black focus:border-black focus:outline-none"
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
              className="w-24 rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-sm text-black focus:border-black focus:outline-none"
            >
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
            </select>
          </div>
        </div>

        {canManageLeads && usersQuery.data && usersQuery.data.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-neutral-200 pt-3">
            <label htmlFor="leads-assignee-filter" className="text-xs font-medium text-neutral-600">
              Assignee
            </label>
            <select
              id="leads-assignee-filter"
              value={assignedToFilter}
              onChange={(e) => {
                setAssignedToFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-neutral-300 bg-white px-2.5 py-1 text-xs text-black focus:border-black focus:outline-none"
            >
              <option value="">All members</option>
              {usersQuery.data.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name} ({member.role})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Bulk Audit Bar */}
      <Can roles={['ADMIN', 'MANAGER']}>
        {selectedLeadIds.length > 0 && (
          <div className="flex flex-col gap-3 rounded-md border border-black bg-neutral-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-semibold text-black tabular-nums">
                {selectedLeadIds.length} selected (max 10)
              </span>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-black">
                <input
                  type="checkbox"
                  checked={bulkForceRefresh}
                  onChange={(e) => setBulkForceRefresh(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-neutral-400 accent-black"
                />
                <span>Force refresh</span>
              </label>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedLeadIds([])}
                className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-black hover:bg-neutral-100"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={bulkAudit.isPending}
                onClick={() => void handleRunBulkAudit()}
                className="rounded-md bg-black px-3.5 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
              >
                {bulkAudit.isPending ? 'Running...' : 'Run Bulk Audit'}
              </button>
            </div>
          </div>
        )}
      </Can>

      {bulkError !== null && <ErrorAlert error={bulkError} title="Bulk audit failed" />}

      {leadsQuery.isError && (
        <ErrorAlert
          error={leadsQuery.error}
          title="Unable to load leads"
          onRetry={() => void leadsQuery.refetch()}
        />
      )}

      {/* Leads Table */}
      <div className="overflow-hidden rounded-lg border border-neutral-200 bg-white">
        {leadsQuery.isLoading ? (
          <div className="p-10 text-center text-sm text-neutral-500">Loading leads...</div>
        ) : leads.length === 0 ? (
          <div className="p-10 text-center text-sm text-neutral-500">No leads found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-neutral-200 text-left text-sm">
              <thead className="bg-neutral-50 text-xs font-medium text-neutral-500 uppercase">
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
                        className="h-3.5 w-3.5 rounded border-neutral-400 accent-black"
                      />
                    </th>
                  )}
                  <th className="px-4 py-3">Company</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Score</th>
                  <th className="px-4 py-3">Audit</th>
                  <th className="px-4 py-3">Assignee</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 bg-white">
                {leads.map((lead) => (
                  <tr key={lead.id} className="hover:bg-neutral-50">
                    {canManageLeads && (
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          aria-label={`Select ${lead.companyName}`}
                          checked={selectedLeadIds.includes(lead.id)}
                          onChange={() => toggleLeadSelection(lead.id)}
                          className="h-3.5 w-3.5 rounded border-neutral-400 accent-black"
                        />
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <p className="font-medium text-black">{lead.companyName}</p>
                      <p className="font-mono text-xs text-neutral-500">{lead.domain}</p>
                      <p className="text-xs text-neutral-400">{lead.contactEmail}</p>
                    </td>
                    <td className="px-4 py-3">
                      <LeadStatusBadge status={lead.status} />
                    </td>
                    <td className="px-4 py-3">
                      <ScoreBadge score={lead.score} />
                    </td>
                    <td className="px-4 py-3">
                      {lead.latestAudit ? (
                        <div className="space-y-1">
                          <CacheOriginBadge fromCache={lead.latestAudit.fromCache} />
                          <p className="text-xs text-neutral-600 tabular-nums">
                            Perf {lead.latestAudit.performanceScore} · SEO{' '}
                            {lead.latestAudit.seoScore} ·{' '}
                            {lead.latestAudit.sslValid ? 'SSL OK' : 'SSL Fail'}
                          </p>
                        </div>
                      ) : (
                        <span className="text-xs text-neutral-400">Not audited</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-neutral-600">
                      {lead.assignedTo ? lead.assignedTo.name : 'Unassigned'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setInspectorState({ lead, tab: 'audit' })}
                          className="rounded-md bg-black px-2.5 py-1 text-xs font-medium text-white hover:bg-neutral-800"
                        >
                          Audit
                        </button>
                        <button
                          type="button"
                          onClick={() => setInspectorState({ lead, tab: 'outreach' })}
                          className="rounded-md border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-black hover:bg-neutral-100"
                        >
                          Email
                        </button>
                        {canManageLeads && (
                          <button
                            type="button"
                            onClick={() => setFormState({ open: true, mode: 'edit', lead })}
                            className="rounded-md border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-black hover:bg-neutral-100"
                            aria-label={`Edit ${lead.companyName}`}
                          >
                            Edit
                          </button>
                        )}
                        {canDeleteLeads && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(lead)}
                            className="rounded-md border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:border-black hover:text-black"
                            aria-label={`Delete ${lead.companyName}`}
                          >
                            Delete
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

        {meta && meta.total > 0 && (
          <div className="flex flex-col gap-3 border-t border-neutral-200 bg-neutral-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-neutral-600 tabular-nums">
              Page <strong className="text-black">{meta.page}</strong> of{' '}
              <strong className="text-black">{Math.max(1, meta.totalPages)}</strong> ·{' '}
              <strong className="text-black">{meta.total}</strong> total
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={meta.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-md border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-black hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                disabled={meta.page >= meta.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex items-center gap-1 rounded-md border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-black hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40"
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

      {/* Delete confirmation modal */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-lead-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md rounded-lg border border-neutral-300 bg-white p-5 shadow-xl">
            <h2 id="delete-lead-title" className="text-base font-semibold text-black">
              Delete Lead
            </h2>
            <p className="mt-2 text-sm text-neutral-600">
              Delete <strong className="text-black">{deleteTarget.companyName}</strong> (
              {deleteTarget.domain}) and all audit reports?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-md border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-black hover:bg-neutral-100"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteLead.isPending}
                onClick={() => void handleConfirmDelete()}
                className="rounded-md bg-black px-3.5 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
              >
                {deleteLead.isPending ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
