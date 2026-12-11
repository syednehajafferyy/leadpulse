import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  ArrowRight,
  Building2,
  CheckCircle2,
  Coins,
  CreditCard,
  Mail,
  Sparkles,
  Target,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { leadsApi } from '../api/leads.api';
import { Can } from '../components/guards/RoleGuard';
import {
  CacheOriginBadge,
  LeadStatusBadge,
  PlanTierBadge,
  RoleBadge,
  ScoreBadge,
} from '../components/ui/Badges';
import { ErrorAlert } from '../components/ui/ErrorAlert';
import { useAuth } from '../context/AuthContext';

export function DashboardPage(): React.JSX.Element {
  const { user, workspace } = useAuth();

  const statsQuery = useQuery({
    queryKey: ['dashboard', 'stats', user?.id, workspace?.id],
    queryFn: async () => {
      const [allLeads, newLeads, auditedLeads, contactedLeads, convertedLeads] = await Promise.all([
        leadsApi.listLeads({ page: 1, limit: 6, sortBy: 'score', sortOrder: 'desc' }),
        leadsApi.listLeads({ page: 1, limit: 1, status: 'NEW' }),
        leadsApi.listLeads({ page: 1, limit: 1, status: 'AUDITED' }),
        leadsApi.listLeads({ page: 1, limit: 1, status: 'CONTACTED' }),
        leadsApi.listLeads({ page: 1, limit: 1, status: 'CONVERTED' }),
      ]);

      return {
        totalLeads: allLeads.meta.total,
        newCount: newLeads.meta.total,
        auditedCount: auditedLeads.meta.total,
        contactedCount: contactedLeads.meta.total,
        convertedCount: convertedLeads.meta.total,
        topLeads: allLeads.data,
      };
    },
    enabled: Boolean(user && workspace),
  });

  const stats = statsQuery.data;

  return (
    <div className="space-y-6">
      {/* Header banner */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {workspace?.name ?? 'Workspace Dashboard'}
            </h1>
            {workspace && <PlanTierBadge tier={workspace.planTier} />}
            {user && <RoleBadge role={user.role} />}
          </div>
          <p className="mt-1 text-sm text-slate-600">
            {user?.role === 'AGENT'
              ? 'Showing real-time statistics scoped to leads assigned to you.'
              : 'Live B2B domain audit pipeline, opportunity scores, and credit availability.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/leads"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
          >
            <Activity className="h-4 w-4" aria-hidden="true" />
            <span>Open Leads &amp; Audits</span>
          </Link>
          <Can roles={['ADMIN', 'MANAGER']}>
            <Link
              to="/billing"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <CreditCard className="h-4 w-4" aria-hidden="true" />
              <span>Manage Credits</span>
            </Link>
          </Can>
        </div>
      </div>

      {statsQuery.isError && (
        <ErrorAlert
          error={statsQuery.error}
          title="Could not load dashboard metrics"
          onRetry={() => void statsQuery.refetch()}
        />
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Audit Credits
            </span>
            <Coins className="h-4 w-4 text-amber-500" aria-hidden="true" />
          </div>
          <p className="mt-2 text-3xl font-bold text-slate-900 tabular-nums">
            {workspace?.auditCredits ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-500">0 credits on 24h Redis cache hits</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              {user?.role === 'AGENT' ? 'Assigned Leads' : 'Total Leads'}
            </span>
            <Building2 className="h-4 w-4 text-indigo-500" aria-hidden="true" />
          </div>
          <p className="mt-2 text-3xl font-bold text-slate-900 tabular-nums">
            {statsQuery.isLoading ? '—' : (stats?.totalLeads ?? 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {statsQuery.isLoading ? 'Loading...' : `${stats?.newCount ?? 0} awaiting first audit`}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Audited
            </span>
            <Sparkles className="h-4 w-4 text-indigo-600" aria-hidden="true" />
          </div>
          <p className="mt-2 text-3xl font-bold text-slate-900 tabular-nums">
            {statsQuery.isLoading ? '—' : (stats?.auditedCount ?? 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Ready for outreach email</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Contacted
            </span>
            <Mail className="h-4 w-4 text-amber-600" aria-hidden="true" />
          </div>
          <p className="mt-2 text-3xl font-bold text-slate-900 tabular-nums">
            {statsQuery.isLoading ? '—' : (stats?.contactedCount ?? 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Branded audit email sent</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Converted
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          </div>
          <p className="mt-2 text-3xl font-bold text-slate-900 tabular-nums">
            {statsQuery.isLoading ? '—' : (stats?.convertedCount ?? 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Closed B2B engagements</p>
        </div>
      </div>

      {/* Top opportunity leads */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2">
            <Target className="h-5 w-5 text-indigo-600" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">Top Opportunity Leads</h2>
              <p className="text-xs text-slate-500">
                Highest opportunity scores from live PostgreSQL records (higher = greater upside)
              </p>
            </div>
          </div>
          <Link
            to="/leads"
            className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 hover:text-indigo-700"
          >
            <span>View all</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        {statsQuery.isLoading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading live leads...</div>
        ) : !stats || stats.topLeads.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-700">No leads in this view yet.</p>
            <p className="mt-1 text-xs text-slate-500">
              {user?.role === 'AGENT'
                ? 'Ask a workspace manager or admin to assign prospect leads to you.'
                : 'Add your first B2B prospect lead to run SSL/PageSpeed audits and send outreach.'}
            </p>
            <Link
              to="/leads"
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Go to Leads
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-6 py-3">Company &amp; Domain</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3">Opportunity</th>
                  <th className="px-6 py-3">Latest Audit</th>
                  <th className="px-6 py-3">Assigned To</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {stats.topLeads.map((lead) => (
                  <tr key={lead.id} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3.5">
                      <p className="font-semibold text-slate-900">{lead.companyName}</p>
                      <p className="font-mono text-xs text-slate-500">{lead.domain}</p>
                    </td>
                    <td className="px-6 py-3.5">
                      <LeadStatusBadge status={lead.status} />
                    </td>
                    <td className="px-6 py-3.5">
                      <ScoreBadge score={lead.score} />
                    </td>
                    <td className="px-6 py-3.5">
                      {lead.latestAudit ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <CacheOriginBadge fromCache={lead.latestAudit.fromCache} />
                          <span className="text-xs text-slate-500">
                            Perf {lead.latestAudit.performanceScore} · SEO{' '}
                            {lead.latestAudit.seoScore}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">Not audited yet</span>
                      )}
                    </td>
                    <td className="px-6 py-3.5 text-xs text-slate-600">
                      {lead.assignedTo ? lead.assignedTo.name : 'Unassigned'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

