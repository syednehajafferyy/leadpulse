import { useState, type FormEvent } from 'react';
import { Can } from '../components/guards/RoleGuard';
import { RoleBadge } from '../components/ui/Badges';
import { ErrorAlert } from '../components/ui/ErrorAlert';
import { useToast } from '../components/ui/ToastProvider';
import { useAuth } from '../context/AuthContext';
import { useCreateWorkspaceUser, useWorkspaceUsers } from '../hooks/useLeads';
import type { UserRole } from '../types/api';

export function TeamPage(): React.JSX.Element {
  const { user } = useAuth();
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
        title: 'Member added',
        description: `${created.name} (${created.role})`,
      });
    } catch (err: unknown) {
      setError(err);
    }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold tracking-tight text-black">Team</h1>

      {usersQuery.isError && (
        <ErrorAlert
          error={usersQuery.error}
          title="Could not load team members"
          onRetry={() => void usersQuery.refetch()}
        />
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Members list */}
        <div className="overflow-hidden rounded-lg border border-neutral-200 bg-white lg:col-span-2">
          <div className="border-b border-neutral-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-black">Members</h2>
          </div>

          {usersQuery.isLoading ? (
            <div className="p-8 text-center text-sm text-neutral-500">Loading members...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-neutral-200 text-left text-sm">
                <thead className="bg-neutral-50 text-xs font-medium text-neutral-500 uppercase">
                  <tr>
                    <th className="px-5 py-3">Name</th>
                    <th className="px-5 py-3">Email</th>
                    <th className="px-5 py-3">Role</th>
                    <th className="px-5 py-3">Added</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 bg-white">
                  {(usersQuery.data ?? []).map((member) => (
                    <tr key={member.id} className="hover:bg-neutral-50">
                      <td className="px-5 py-3 font-medium text-black">{member.name}</td>
                      <td className="px-5 py-3 text-xs text-neutral-600">{member.email}</td>
                      <td className="px-5 py-3">
                        <RoleBadge role={member.role} />
                      </td>
                      <td className="px-5 py-3 text-xs text-neutral-500 tabular-nums">
                        {new Date(member.createdAt).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* ADMIN-only Add Member */}
        <Can roles={['ADMIN']}>
          <div className="rounded-lg border border-neutral-200 bg-white p-5">
            <h2 className="text-sm font-semibold text-black">Add Member</h2>

            {error !== null && (
              <div className="mt-4">
                <ErrorAlert error={error} title="Could not create user" />
              </div>
            )}

            <form onSubmit={(e) => void handleCreateMember(e)} className="mt-4 space-y-3.5">
              <div>
                <label htmlFor="team-name" className="block text-xs font-medium text-neutral-700">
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
                  className="mt-1 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-black focus:border-black focus:ring-1 focus:ring-black focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="team-email" className="block text-xs font-medium text-neutral-700">
                  Email
                </label>
                <input
                  id="team-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="jordan@company.com"
                  className="mt-1 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-black focus:border-black focus:ring-1 focus:ring-black focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="team-password"
                  className="block text-xs font-medium text-neutral-700"
                >
                  Password
                </label>
                <input
                  id="team-password"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="8+ chars, upper, lower, digit"
                  className="mt-1 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-black focus:border-black focus:ring-1 focus:ring-black focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="team-role" className="block text-xs font-medium text-neutral-700">
                  Role
                </label>
                <select
                  id="team-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="mt-1 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-black focus:border-black focus:outline-none"
                >
                  <option value="AGENT">AGENT</option>
                  <option value="MANAGER">MANAGER</option>
                  <option value="ADMIN">ADMIN</option>
                </select>
              </div>

              <button
                type="submit"
                disabled={createUser.isPending}
                className="w-full rounded-md bg-black px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
              >
                {createUser.isPending ? 'Adding...' : 'Add Member'}
              </button>
            </form>
          </div>
        </Can>
      </div>
    </div>
  );
}
