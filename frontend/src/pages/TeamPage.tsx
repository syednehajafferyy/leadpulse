import { UserPlus, Users } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Can } from '../components/guards/RoleGuard';
import { RoleBadge } from '../components/ui/Badges';
import { ErrorAlert } from '../components/ui/ErrorAlert';
import { useToast } from '../components/ui/ToastProvider';
import { useAuth } from '../context/AuthContext';
import { useCreateWorkspaceUser, useWorkspaceUsers } from '../hooks/useLeads';
import type { UserRole } from '../types/api';

export function TeamPage(): React.JSX.Element {
  const { user, workspace } = useAuth();
  const { pushToast } = useToast();
  const canListUsers = user?.role === 'ADMIN' || user?.role === 'MANAGER';

  const usersQuery = useWorkspaceUsers(canListUsers);
  const createUser = useCreateWorkspaceUser();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('AGENT');
  const [error, setError] = useState<unknown>(null);

  async function handleCreateMember(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);
    try {
      const created = await createUser.mutateAsync({
        name: name.trim(),
        email: email.trim(),
        password,
        role,
      });
      setName('');
      setEmail('');
      setPassword('');
      setRole('AGENT');
      pushToast({
        variant: 'success',
        title: 'Team member added',
        description: `${created.name} (${created.role}) can now sign in to ${workspace?.name ?? 'the workspace'}.`,
      });
    } catch (err: unknown) {
      setError(err);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Workspace Team</h1>
        <p className="mt-1 text-sm text-slate-600">
          Active members in <strong>{workspace?.name}</strong>. Admins can provision additional
          ADMIN, MANAGER, or AGENT accounts.
        </p>
      </div>

      {usersQuery.isError && (
        <ErrorAlert
          error={usersQuery.error}
          title="Could not load workspace users"
          onRetry={() => void usersQuery.refetch()}
        />
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Members list */}
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs lg:col-span-2">
          <div className="flex items-center gap-2 border-b border-slate-200 px-6 py-4">
            <Users className="h-5 w-5 text-indigo-600" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">Active Members</h2>
          </div>

          {usersQuery.isLoading ? (
            <div className="p-8 text-center text-sm text-slate-500">Loading team members...</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {(usersQuery.data ?? []).map((member) => (
                <div
                  key={member.id}
                  className="flex items-center justify-between gap-4 px-6 py-4"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">{member.name}</p>
                    <p className="truncate text-xs text-slate-500">{member.email}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <RoleBadge role={member.role} />
                    <span className="text-xs text-slate-400">
                      {new Date(member.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ADMIN-only Create Member card */}
        <Can roles={['ADMIN']}>
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-violet-600" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-900">Provision Member</h2>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Creates a user directly inside your isolated workspace (ADMIN only).
            </p>

            {error !== null && (
              <div className="mt-4">
                <ErrorAlert error={error} title="Could not create user" />
              </div>
            )}

            <form onSubmit={(e) => void handleCreateMember(e)} className="mt-4 space-y-3.5">
              <div>
                <label htmlFor="team-name" className="block text-xs font-medium text-slate-700">
                  Full name
                </label>
                <input
                  id="team-name"
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Jordan Patel"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="team-email" className="block text-xs font-medium text-slate-700">
                  Email
                </label>
                <input
                  id="team-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="jordan@agency.com"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="team-password"
                  className="block text-xs font-medium text-slate-700"
                >
                  Initial password
                </label>
                <input
                  id="team-password"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Upper, lower, digit (8+ chars)"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="team-role" className="block text-xs font-medium text-slate-700">
                  Role
                </label>
                <select
                  id="team-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                >
                  <option value="AGENT">AGENT</option>
                  <option value="MANAGER">MANAGER</option>
                  <option value="ADMIN">ADMIN</option>
                </select>
              </div>

              <button
                type="submit"
                disabled={createUser.isPending}
                className="w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {createUser.isPending ? 'Creating...' : 'Create Workspace User'}
              </button>
            </form>
          </div>
        </Can>
      </div>
    </div>
  );
}

