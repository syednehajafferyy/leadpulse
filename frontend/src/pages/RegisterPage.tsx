import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ErrorAlert } from '../components/ui/ErrorAlert';
import { useToast } from '../components/ui/ToastProvider';
import { useAuth } from '../context/AuthContext';

export function RegisterPage(): React.JSX.Element {
  const { isAuthenticated, isBootstrapping, register } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<unknown>(null);

  if (!isBootstrapping && isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const trimmedWorkspace = workspaceName.trim();
      const session = await register({
        name: name.trim(),
        email: email.trim(),
        password,
        ...(trimmedWorkspace.length > 0 ? { workspaceName: trimmedWorkspace } : {}),
      });
      pushToast({
        variant: 'success',
        title: 'Workspace created',
        description: `${session.workspace.name} (${session.workspace.auditCredits} credits)`,
      });
      navigate('/dashboard', { replace: true });
    } catch (err: unknown) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col justify-center bg-white px-4 py-12 sm:px-6">
      <div className="mx-auto w-full max-w-sm">
        <p className="text-lg font-semibold tracking-tight text-black">LeadPulse</p>

        <div className="mt-6 rounded-lg border border-neutral-200 bg-white p-6">
          <h1 className="text-lg font-semibold text-black">Create workspace</h1>

          {error !== null && (
            <div className="mt-4">
              <ErrorAlert error={error} title="Registration failed" />
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
            <div>
              <label htmlFor="register-name" className="block text-xs font-medium text-neutral-700">
                Full name
              </label>
              <input
                id="register-name"
                name="name"
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Rivera"
                className="mt-1.5 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-black focus:border-black focus:ring-1 focus:ring-black focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="register-workspace"
                className="block text-xs font-medium text-neutral-700"
              >
                Workspace name <span className="text-neutral-400">(optional)</span>
              </label>
              <input
                id="register-workspace"
                name="workspaceName"
                type="text"
                maxLength={120}
                value={workspaceName}
                onChange={(e) => setWorkspaceName(e.target.value)}
                placeholder="Northstar Agency"
                className="mt-1.5 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-black focus:border-black focus:ring-1 focus:ring-black focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="register-email"
                className="block text-xs font-medium text-neutral-700"
              >
                Email
              </label>
              <input
                id="register-email"
                name="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="alex@northstar.agency"
                className="mt-1.5 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-black focus:border-black focus:ring-1 focus:ring-black focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="register-password"
                className="block text-xs font-medium text-neutral-700"
              >
                Password
              </label>
              <input
                id="register-password"
                name="password"
                type="password"
                required
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="8+ chars, upper, lower, digit"
                className="mt-1.5 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-black focus:border-black focus:ring-1 focus:ring-black focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-md bg-black px-4 py-2 text-sm font-medium text-white transition hover:bg-neutral-800 focus:ring-2 focus:ring-black focus:ring-offset-2 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? 'Creating...' : 'Create workspace'}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-neutral-600">
            Already registered?{' '}
            <Link
              to="/login"
              className="font-medium text-black underline underline-offset-2 hover:text-neutral-700"
            >
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
