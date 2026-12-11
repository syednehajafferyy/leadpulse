import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../App';
import { authApi } from '../api/auth.api';
import { ApiClientError } from '../api/errors';
import { leadsApi } from '../api/leads.api';
import {
  MOCK_AUDIT_REPORT,
  MOCK_LEAD,
  MOCK_WORKSPACE,
  flushAsyncUi,
  makeMockUser,
  renderWithProviders,
  setInputValue,
} from './testUtils';

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('Leads Management, Role Permissions, Audit Inspector & Outreach Email UI', () => {
  it('enforces ADMIN vs MANAGER vs AGENT UI action visibility on /leads', async () => {
    vi.spyOn(leadsApi, 'listLeads').mockResolvedValue({
      success: true,
      data: [MOCK_LEAD],
      meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
    });
    vi.spyOn(authApi, 'listUsers').mockResolvedValue([makeMockUser('ADMIN'), makeMockUser('AGENT')]);

    // ADMIN sees Add Lead, Edit, and Delete
    const adminView = await renderWithProviders(<AppRoutes />, {
      initialEntries: ['/leads'],
      user: makeMockUser('ADMIN'),
      workspace: MOCK_WORKSPACE,
    });
    await flushAsyncUi();
    expect(adminView.container.textContent).toContain('Add Lead');
    expect(adminView.container.querySelector('button[aria-label="Edit Acme Academy Group"]')).not.toBeNull();
    expect(adminView.container.querySelector('button[aria-label="Delete Acme Academy Group"]')).not.toBeNull();
    await adminView.unmount();

    // MANAGER sees Add Lead & Edit, but NO Delete
    const managerView = await renderWithProviders(<AppRoutes />, {
      initialEntries: ['/leads'],
      user: makeMockUser('MANAGER'),
      workspace: MOCK_WORKSPACE,
    });
    await flushAsyncUi();
    expect(managerView.container.textContent).toContain('Add Lead');
    expect(managerView.container.querySelector('button[aria-label="Edit Acme Academy Group"]')).not.toBeNull();
    expect(managerView.container.querySelector('button[aria-label="Delete Acme Academy Group"]')).toBeNull();
    await managerView.unmount();

    // AGENT sees assigned-only banner + Audit/Email, NO Add/Edit/Delete
    const agentView = await renderWithProviders(<AppRoutes />, {
      initialEntries: ['/leads'],
      user: makeMockUser('AGENT'),
      workspace: MOCK_WORKSPACE,
    });
    await flushAsyncUi();
    expect(agentView.container.textContent).toContain('Agent View:');
    expect(agentView.container.textContent).not.toContain('Add Lead');
    expect(agentView.container.querySelector('button[aria-label="Edit Acme Academy Group"]')).toBeNull();
    expect(agentView.container.querySelector('button[aria-label="Delete Acme Academy Group"]')).toBeNull();
    await agentView.unmount();
  });

  it('displays loading and error states with retry when leads fetch fails', async () => {
    const listSpy = vi
      .spyOn(leadsApi, 'listLeads')
      .mockRejectedValueOnce(
        new ApiClientError({
          statusCode: 500,
          code: 'DATABASE_UNAVAILABLE',
          message: 'Could not query leads table',
          requestId: 'req-leads-err',
        }),
      )
      .mockResolvedValueOnce({
        success: true,
        data: [MOCK_LEAD],
        meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
      });
    vi.spyOn(authApi, 'listUsers').mockResolvedValue([]);

    const mounted = await renderWithProviders(<AppRoutes />, {
      initialEntries: ['/leads'],
      user: makeMockUser('ADMIN'),
      workspace: MOCK_WORKSPACE,
    });
    await flushAsyncUi();

    expect(mounted.container.textContent).toContain('Unable to load leads');
    expect(mounted.container.textContent).toContain('Could not query leads table');
    expect(mounted.container.textContent).toContain('req-leads-err');

    const retryBtn = Array.from(mounted.container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Try again'),
    );
    await act(async () => {
      retryBtn?.click();
    });
    await flushAsyncUi();

    expect(listSpy).toHaveBeenCalledTimes(2);
    expect(mounted.container.textContent).toContain('Acme Academy Group');
    await mounted.unmount();
  });

  it('runs a cached audit in Audit Inspector, updates live credit pill, and dispatches outreach email', async () => {
    vi.spyOn(leadsApi, 'listLeads').mockResolvedValue({
      success: true,
      data: [MOCK_LEAD],
      meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
    });
    vi.spyOn(leadsApi, 'getLeadById').mockResolvedValue({
      ...MOCK_LEAD,
      auditReports: [MOCK_AUDIT_REPORT],
    });
    vi.spyOn(authApi, 'listUsers').mockResolvedValue([makeMockUser('ADMIN')]);

    const runAuditSpy = vi.spyOn(leadsApi, 'runSingleAudit').mockResolvedValue({
      leadId: MOCK_LEAD.id,
      domain: MOCK_LEAD.domain,
      opportunityScore: 68,
      status: 'AUDITED',
      fromCache: true,
      creditCharged: 0,
      remainingCredits: 24,
      durationMs: 11,
      report: { ...MOCK_AUDIT_REPORT, fromCache: true },
    });

    const sendEmailSpy = vi.spyOn(leadsApi, 'sendAuditEmail').mockResolvedValue({
      lead: { ...MOCK_LEAD, status: 'CONTACTED' },
      recipientEmail: 'it@acme-school.org',
      subject: 'Website Audit Report for Acme Academy Group',
      messageId: '<msg-test-001@leadpulse.local>',
      previewUrl: 'https://ethereal.email/message/test-001',
    });

    const mounted = await renderWithProviders(<AppRoutes />, {
      initialEntries: ['/leads'],
      user: makeMockUser('MANAGER'),
      workspace: MOCK_WORKSPACE,
    });
    await flushAsyncUi();

    // Open Audit Inspector modal
    const auditBtn = Array.from(mounted.container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Audit',
    );
    expect(auditBtn).toBeDefined();

    await act(async () => {
      auditBtn?.click();
    });
    await flushAsyncUi();

    // MANAGER sees Force Refresh toggle
    expect(mounted.container.textContent).toContain('Force Refresh (bypass 24h Redis cache)');

    // Click Run API Audit
    const runBtn = Array.from(mounted.container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Run API Audit'),
    );
    await act(async () => {
      runBtn?.click();
    });
    await flushAsyncUi();

    expect(runAuditSpy).toHaveBeenCalledWith(MOCK_LEAD.id, { forceRefresh: false });
    expect(mounted.container.textContent).toContain('Redis Cached (11ms)');
    expect(mounted.container.textContent).toContain('Credit charged: 0');
    // Header credit pill synced from audit result remainingCredits
    const creditPill = mounted.container.querySelector('[data-testid="header-credit-pill"]');
    expect(creditPill?.textContent).toContain('24 audit credits');

    // Switch to Email Outreach tab and submit
    const outreachTabBtn = Array.from(mounted.container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Email Outreach'),
    );
    await act(async () => {
      outreachTabBtn?.click();
    });
    await flushAsyncUi();

    const noteTextarea = mounted.container.querySelector('#outreach-message') as HTMLTextAreaElement;
    const outreachForm = noteTextarea.closest('form') as HTMLFormElement;
    await act(async () => {
      setInputValue(noteTextarea, 'Quick site review attached.');
      outreachForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await flushAsyncUi();

    expect(sendEmailSpy).toHaveBeenCalledWith(MOCK_LEAD.id, {
      customMessage: 'Quick site review attached.',
    });
    expect(mounted.container.textContent).toContain('Branded HTML audit email delivered');
    expect(mounted.container.textContent).toContain('<msg-test-001@leadpulse.local>');
    expect(mounted.container.textContent).toContain('Open SMTP Preview URL');

    await mounted.unmount();
  });
});

