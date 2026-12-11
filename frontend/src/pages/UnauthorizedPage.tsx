import { ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function UnauthorizedPage(): React.JSX.Element {
  const { user } = useAuth();

  return (
    <div className="mx-auto max-w-lg py-16 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-rose-600">
        <ShieldAlert className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="mt-4 text-2xl font-bold text-slate-900">Access Restricted</h1>
      <p className="mt-2 text-sm text-slate-600">
        Your current role ({user?.role ?? 'UNKNOWN'}) does not have permission to view this page.
        Backend RBAC enforces workspace permissions on every API route.
      </p>
      <div className="mt-6 flex items-center justify-center gap-3">
        <Link
          to="/dashboard"
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          Back to Dashboard
        </Link>
        <Link
          to="/leads"
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Open Leads
        </Link>
      </div>
    </div>
  );
}

