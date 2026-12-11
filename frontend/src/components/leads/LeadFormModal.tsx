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
          description: `${created.companyName} (${created.domain})`,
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
          description: updated.companyName,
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div className="w-full max-w-lg rounded-lg border border-neutral-300 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-4">
          <h2 id="lead-form-modal-title" className="text-base font-semibold text-black">
            {mode === 'create' ? 'Add Lead' : 'Edit Lead'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-neutral-500 hover:bg-neutral-100 hover:text-black"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5">
          {error !== null && <ErrorAlert error={error} title="Could not save lead" />}

          <div>
            <label htmlFor="lead-company" className="block text-xs font-medium text-neutral-700">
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
              className="mt-1.5 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-black focus:border-black focus:ring-1 focus:ring-black focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="lead-domain" className="block text-xs font-medium text-neutral-700">
              Domain
            </label>
            <input
              id="lead-domain"
              type="text"
              required
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder="acme-school.org"
              className="mt-1.5 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 font-mono text-sm text-black focus:border-black focus:ring-1 focus:ring-black focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="lead-email" className="block text-xs font-medium text-neutral-700">
              Contact email
            </label>
            <input
              id="lead-email"
              type="email"
              required
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="contact@acme-school.org"
              className="mt-1.5 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-black focus:border-black focus:ring-1 focus:ring-black focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="lead-assignee" className="block text-xs font-medium text-neutral-700">
                Assignee
              </label>
              <select
                id="lead-assignee"
                value={assignedToId}
                onChange={(e) => setAssignedToId(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-black focus:border-black focus:ring-1 focus:ring-black focus:outline-none"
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
                <label htmlFor="lead-status" className="block text-xs font-medium text-neutral-700">
                  Status
                </label>
                <select
                  id="lead-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as LeadStatus)}
                  className="mt-1.5 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-black focus:border-black focus:ring-1 focus:ring-black focus:outline-none"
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

          <div className="flex items-center justify-end gap-2 border-t border-neutral-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-neutral-300 bg-white px-3.5 py-2 text-xs font-medium text-black hover:bg-neutral-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded-md bg-black px-3.5 py-2 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
            >
              {isPending ? 'Saving...' : mode === 'create' ? 'Create Lead' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
