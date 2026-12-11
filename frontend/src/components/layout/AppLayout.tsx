import {
  Activity,
  Building2,
  Coins,
  CreditCard,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Menu,
  Users,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { frontendEnv } from '../../config/env';
import { useAuth } from '../../context/AuthContext';
import type { UserRole } from '../../types/api';
import { PlanTierBadge, RoleBadge } from '../ui/Badges';
import { useToast } from '../ui/ToastProvider';

interface NavItemConfig {
  readonly to: string;
  readonly label: string;
  readonly icon: typeof LayoutDashboard;
  readonly allowedRoles: ReadonlyArray<UserRole>;
}

const NAV_ITEMS: ReadonlyArray<NavItemConfig> = [
  {
    to: '/dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    allowedRoles: ['ADMIN', 'MANAGER', 'AGENT'],
  },
  {
    to: '/leads',
    label: 'Leads & Audits',
    icon: Activity,
    allowedRoles: ['ADMIN', 'MANAGER', 'AGENT'],
  },
  {
    to: '/billing',
    label: 'Billing & Credits',
    icon: CreditCard,
    allowedRoles: ['ADMIN', 'MANAGER'],
  },
  {
    to: '/team',
    label: 'Team',
    icon: Users,
    allowedRoles: ['ADMIN', 'MANAGER'],
  },
];

export function AppLayout(): React.JSX.Element {
  const { user, workspace, logout } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const visibleNavItems = NAV_ITEMS.filter((item) =>
    user ? item.allowedRoles.includes(user.role) : false,
  );

  async function handleLogout(): Promise<void> {
    setLoggingOut(true);
    try {
      await logout();
      pushToast({ variant: 'info', title: 'Signed out successfully' });
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Mobile drawer backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
          <Link to="/dashboard" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
              <Activity className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <span className="block text-sm font-bold tracking-tight text-slate-900">
                LeadPulse
              </span>
              <span className="block text-[11px] font-medium text-slate-500">
                B2B Audit SaaS
              </span>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Workspace card */}
        {workspace && (
          <div className="border-b border-slate-200 px-4 py-3.5">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Workspace</span>
            </div>
            <p className="mt-1 truncate text-sm font-semibold text-slate-900">{workspace.name}</p>
            <div className="mt-2 flex items-center justify-between gap-2">
              <PlanTierBadge tier={workspace.planTier} />
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
                <Coins className="h-3 w-3" aria-hidden="true" />
                {workspace.auditCredits} credits
              </span>
            </div>
          </div>
        )}

        {/* Navigation links */}
        <nav aria-label="Main navigation" className="flex-1 space-y-1 p-3">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                    isActive
                      ? 'bg-indigo-50 text-indigo-700'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        {/* Bottom links & user profile */}
        <div className="border-t border-slate-200 p-3">
          <a
            href={frontendEnv.apiDocsUrl}
            target="_blank"
            rel="noreferrer"
            className="mb-3 flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
          >
            <span>OpenAPI Swagger Docs</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>

          {user && (
            <div className="rounded-lg bg-slate-50 p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-xs font-semibold text-slate-900">{user.name}</p>
                <RoleBadge role={user.role} />
              </div>
              <p className="mt-0.5 truncate text-xs text-slate-500">{user.email}</p>
              <button
                type="button"
                disabled={loggingOut}
                onClick={() => void handleLogout()}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{loggingOut ? 'Signing out...' : 'Sign out'}</span>
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main content area */}
      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:block">
              <p className="text-xs font-medium text-slate-500">Active Workspace</p>
              <p className="text-sm font-semibold text-slate-900">
                {workspace?.name ?? 'LeadPulse'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {workspace && (
              <div
                data-testid="header-credit-pill"
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900"
              >
                <Coins className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                <span>{workspace.auditCredits} audit credits</span>
              </div>
            )}
            {user && <RoleBadge role={user.role} />}
          </div>
        </header>

        <main className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

