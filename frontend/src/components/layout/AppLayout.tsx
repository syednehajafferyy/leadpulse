import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import type { UserRole } from '../../types/api';
import { PlanTierBadge, RoleBadge } from '../ui/Badges';
import { useToast } from '../ui/ToastProvider';

interface NavItemConfig {
  readonly to: string;
  readonly label: string;
  readonly allowedRoles: ReadonlyArray<UserRole>;
}

const NAV_ITEMS: ReadonlyArray<NavItemConfig> = [
  {
    to: '/dashboard',
    label: 'Dashboard',
    allowedRoles: ['ADMIN', 'MANAGER', 'AGENT'],
  },
  {
    to: '/leads',
    label: 'Leads & Audits',
    allowedRoles: ['ADMIN', 'MANAGER', 'AGENT'],
  },
  {
    to: '/billing',
    label: 'Billing',
    allowedRoles: ['ADMIN', 'MANAGER'],
  },
  {
    to: '/team',
    label: 'Team',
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
      pushToast({ variant: 'info', title: 'Signed out' });
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="min-h-screen bg-white text-black">
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-60 flex-col border-r border-neutral-200 bg-white transition-transform duration-150 lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-14 items-center justify-between border-b border-neutral-200 px-5">
          <Link to="/dashboard" className="text-base font-semibold tracking-tight text-black">
            LeadPulse
          </Link>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded p-1 text-neutral-500 hover:bg-neutral-100 hover:text-black lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav aria-label="Main navigation" className="flex-1 space-y-0.5 p-3">
          {visibleNavItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `block rounded-md px-3 py-2 text-sm font-medium transition ${
                  isActive
                    ? 'bg-black text-white'
                    : 'text-neutral-700 hover:bg-neutral-100 hover:text-black'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        {user && (
          <div className="border-t border-neutral-200 p-4">
            <p className="truncate text-sm font-medium text-black">{user.name}</p>
            <p className="mt-0.5 truncate text-xs text-neutral-500">{user.email}</p>
            <button
              type="button"
              disabled={loggingOut}
              onClick={() => void handleLogout()}
              className="mt-3 w-full rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-black transition hover:bg-neutral-100 disabled:opacity-50"
            >
              {loggingOut ? 'Signing out...' : 'Sign out'}
            </button>
          </div>
        )}
      </aside>

      {/* Main content area */}
      <div className="lg:pl-60">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-neutral-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded p-1.5 text-neutral-700 hover:bg-neutral-100 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-black">
                {workspace?.name ?? 'LeadPulse'}
              </span>
              {workspace && <PlanTierBadge tier={workspace.planTier} />}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {workspace && (
              <span
                data-testid="header-credit-pill"
                className="inline-flex items-center rounded border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-black tabular-nums"
              >
                {workspace.auditCredits} audit credits
              </span>
            )}
            {user && <RoleBadge role={user.role} />}
          </div>
        </header>

        <main className="mx-auto max-w-6xl p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
