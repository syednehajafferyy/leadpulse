import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function UnauthorizedPage(): React.JSX.Element {
  const { user } = useAuth();

  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <p className="font-mono text-xs text-neutral-500">403</p>
      <h1 className="mt-2 text-xl font-semibold text-black">Access Restricted</h1>
      <p className="mt-2 text-sm text-neutral-600">
        Role {user?.role ?? 'UNKNOWN'} cannot access this page.
      </p>
      <div className="mt-6 flex items-center justify-center gap-3">
        <Link
          to="/dashboard"
          className="rounded-md bg-black px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
        >
          Dashboard
        </Link>
        <Link
          to="/leads"
          className="rounded-md border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-black hover:bg-neutral-100"
        >
          Leads &amp; Audits
        </Link>
      </div>
    </div>
  );
}
