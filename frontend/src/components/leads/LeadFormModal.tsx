import { X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useCreateLead, useUpdateLead } from '../../hooks/useLeads';
import type { LeadDto, LeadStatus, PublicUserDto } from '../../types/api';
import { ErrorAlert } from '../ui/ErrorAlert';
import { useToast } from '../ui/ToastProvider';

export interface LeadFormModalProps {
  readonly open: boolean;
  readonly mode: 'create' | 'edit';
  readonly lead: LeadDto | null;
  readonly users: ReadonlyArray<PublicUserDto>;
  readonly onClose: () => void;
}

const LEAD_STATUSES: ReadonlyArray<LeadStatus> = ['NEW', 'AUDITED', 'CONTACTED', 'CONVERTED'];

export function LeadFormModal({
  open,
  mode,
  lead,
  users,
  onClose,
}: LeadFormModalProps): React.JSX.Element | null {
  const { pushToast } = useToast();
  const createLead = useCreateLead();
  const updateLead = useUpdateLead();

  const [companyName, setCompanyName] = useState('');
  const [domain, setDomain] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [status, setStatus] = useState<LeadStatus>('NEW');
  const [assignedToId, setAssignedToId] = useState<string>('');
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (mode === 'edit' && lead) {
      setCompanyName(lead.companyName);
      setDomain(lead.domain);
      setContactEmail(lead.contactEmail);
      setStatus(lead.status);
      setAssignedToId(lead.assignedToId ?? '');
    } else {
      setCompanyName('');
      setDomain('');
      setContactEmail('');
      setStatus('NEW');
      setAssignedToId('');
    }
  }, [open, mode, lead]);

  if (!open) {
    return null;
  }

  const isPending = createLead.isPending || updateLead.isPending;

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);

    try {
      if (mode === 'create') {
        const created = await createLead.mutateAsync({
          companyName: companyName.trim(),
          domain: domain.trim(),
          contactEmail: contactEmail.trim(),
          assignedToId: assignedToId ? assignedToId : null,
        });
        pushToast({
          variant: 'success',
          title: 'Lead created',
          description: `${created.companyName} (${created.domain}) added to workspace.`,
        });
      } else if (lead) {
        const updated = await updateLead.mutateAsync({
          leadId: lead.id,
          input: {
            companyName: companyName.trim(),
            domain: domain.trim(),
            contactEmail: contactEmail.trim(),
            status,
            assignedToId: assignedToId ? assignedToId : null,
          },
        });
        pushToast({
          variant: 'success',
          title: 'Lead updated',
          description: `${updated.companyName} changes saved.`,
        });
      }
      onClose();
    } catch (err: unknown) {
      setError(err);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="lead-form-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 id="lead-form-modal-title" className="text-lg font-bold text-slate-900">
            {mode === 'create' ? 'Add New Prospect Lead' : 'Edit Prospect Lead'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-6">
          {error !== null && <ErrorAlert error={error} title="Could not save lead" />}

          <div>
            <label htmlFor="lead-company" className="block text-sm font-medium text-slate-700">
              Company name
            </label>
            <input
              id="lead-company"
              type="text"
              required
              minLength={2}
              maxLength={160}
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Acme Academy Group"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="lead-domain" className="block text-sm font-medium text-slate-700">
              Public business domain
            </label>
            <input
              id="lead-domain"
              type="text"
              required
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder="acme-school.org"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
            />
            <p className="mt-1 text-xs text-slate-500">
              Private IPs, localhost, and internal hostnames are blocked by SSRF validation.
            </p>
          </div>

          <div>
            <label htmlFor="lead-email" className="block text-sm font-medium text-slate-700">
              Contact email
            </label>
            <input
              id="lead-email"
              type="email"
              required
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="it-director@acme-school.org"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="lead-assignee" className="block text-sm font-medium text-slate-700">
                Assigned team member
              </label>
              <select
                id="lead-assignee"
                value={assignedToId}
                onChange={(e) => setAssignedToId(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
              >
                <option value="">Unassigned</option>
                {users.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name} ({member.role})
                  </option>
                ))}
              </select>
            </div>

            {mode === 'edit' && (
              <div>
                <label htmlFor="lead-status" className="block text-sm font-medium text-slate-700">
                  Pipeline status
                </label>
                <select
                  id="lead-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as LeadStatus)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                >
                  {LEAD_STATUSES.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {isPending ? 'Saving...' : mode === 'create' ? 'Create Lead' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

