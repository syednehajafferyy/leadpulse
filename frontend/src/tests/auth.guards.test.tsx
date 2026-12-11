import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../App';
import { authApi } from '../api/auth.api';
import { billingApi } from '../api/billing.api';
import { ApiClientError } from '../api/errors';
import { leadsApi } from '../api/leads.api';
import {
  MOCK_BILLING_SUMMARY,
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

describe('Authentication, Protected Routes & Role-Based Route Guards', () => {
  it('redirects unauthenticated visitors from protected /leads route to /login', async () => {
    const mounted = await renderWithProviders(<AppRoutes />, {
      initialEntries: ['/leads'],
      user: null,
      workspace: null,
      skipBootstrap: true,
    });

    expect(mounted.container.querySelector('h1')?.textContent).toBe('Sign in');
    expect(mounted.container.querySelector('#login-email')).not.toBeNull();
    await mounted.unmount();
  });

  it('shows bootstrap loading state while attempting silent HttpOnly refresh on mount', async () => {
    vi.spyOn(authApi, 'refresh').mockImplementation(
      () => new Promise(() => undefined), // keep pending during check
    );

    const mounted = await renderWithProviders(<AppRoutes />, {
      initialEntries: ['/dashboard'],
      skipBootstrap: false,
    });

    expect(mounted.container.textContent).toContain('Loading workspace...');
    await mounted.unmount();
  });

  it('blocks AGENT from /billing via RoleGuard and redirects to Unauthorized screen', async () => {
    const mounted = await renderWithProviders(<AppRoutes />, {
      initialEntries: ['/billing'],
      user: makeMockUser('AGENT'),
      workspace: MOCK_WORKSPACE,
      skipBootstrap: true,
    });

    expect(mounted.container.textContent).toContain('Access Restricted');
    expect(mounted.container.textContent).toContain('AGENT');
    // AGENT navigation must not expose Billing, Team, or Swagger links
    const navText = mounted.container.querySelector('nav')?.textContent ?? '';
    expect(navText).toContain('Dashboard');
    expect(navText).toContain('Leads & Audits');
    expect(navText).not.toContain('Billing');
    expect(navText).not.toContain('Team');
    expect(mounted.container.textContent).not.toContain('Swagger');
    await mounted.unmount();
  });

  it('allows MANAGER on /billing for credit packs while hiding ADMIN-only billing console, and exposes full console to ADMIN', async () => {
    vi.spyOn(billingApi, 'getSummary').mockResolvedValue(MOCK_BILLING_SUMMARY);
    vi.spyOn(billingApi, 'listWebhooks').mockResolvedValue({
      success: true,
      data: [],
      meta: { total: 0, page: 1, limit: 10, totalPages: 0 },
    });

    const managerMounted = await renderWithProviders(<AppRoutes />, {
      initialEntries: ['/billing'],
      user: makeMockUser('MANAGER'),
      workspace: MOCK_WORKSPACE,
      skipBootstrap: true,
    });
    await flushAsyncUi();

    expect(managerMounted.container.textContent).toContain('Starter Audit Pack');
    expect(managerMounted.container.textContent).not.toContain('ADMIN Billing Console');
    await managerMounted.unmount();

    const adminMounted = await renderWithProviders(<AppRoutes />, {
      initialEntries: ['/billing'],
      user: makeMockUser('ADMIN'),
      workspace: MOCK_WORKSPACE,
      skipBootstrap: true,
    });
    await flushAsyncUi();

    expect(adminMounted.container.textContent).toContain('Starter Audit Pack');
    expect(adminMounted.container.textContent).toContain('ADMIN Billing Console');
    expect(adminMounted.container.textContent).toContain('Webhook Audit Logs');
    expect(adminMounted.container.textContent).toContain('Quota Override');
    await adminMounted.unmount();
  });

  it('renders backend error with requestId on failed login, then navigates to Dashboard on valid login and signs out cleanly', async () => {
    const loginSpy = vi
      .spyOn(authApi, 'login')
      .mockRejectedValueOnce(
        new ApiClientError({
          statusCode: 401,
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password',
          requestId: 'req-login-401',
        }),
      )
      .mockResolvedValueOnce({
        accessToken: 'jwt-valid-login',
        expiresInSeconds: 900,
        user: makeMockUser('ADMIN'),
        workspace: MOCK_WORKSPACE,
      });

    const logoutSpy = vi.spyOn(authApi, 'logout').mockResolvedValue(undefined);
    vi.spyOn(leadsApi, 'listLeads').mockResolvedValue({
      success: true,
      data: [MOCK_LEAD],
      meta: { total: 1, page: 1, limit: 6, totalPages: 1 },
    });

    const mounted = await renderWithProviders(<AppRoutes />, {
      initialEntries: ['/login'],
      user: null,
      workspace: null,
      skipBootstrap: true,
    });

    const emailInput = mounted.container.querySelector('#login-email') as HTMLInputElement;
    const passInput = mounted.container.querySelector('#login-password') as HTMLInputElement;
    const form = mounted.container.querySelector('form') as HTMLFormElement;

    await act(async () => {
      setInputValue(emailInput, 'admin@leadpulse.local');
      setInputValue(passInput, 'WrongPass123');
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await flushAsyncUi();

    expect(mounted.container.textContent).toContain('Invalid email or password');
    expect(mounted.container.textContent).toContain('req-login-401');

    // Now submit valid credentials
    await act(async () => {
      setInputValue(passInput, 'ValidPass123');
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await flushAsyncUi();

    expect(loginSpy).toHaveBeenCalledTimes(2);
    expect(mounted.container.textContent).toContain('LeadPulse Demo Agency');
    expect(mounted.container.textContent).toContain('Top Opportunity Leads');

    // Trigger logout button
    const signOutBtn = Array.from(mounted.container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Sign out'),
    );
    expect(signOutBtn).toBeDefined();

    await act(async () => {
      signOutBtn?.click();
    });
    await flushAsyncUi();

    expect(logoutSpy).toHaveBeenCalledTimes(1);
    expect(mounted.container.querySelector('h1')?.textContent).toBe('Sign in');
    expect(mounted.container.querySelector('#login-email')).not.toBeNull();

    await mounted.unmount();
  });

  it('enforces ADMIN vs MANAGER visibility on /team and keeps navigation clean', async () => {
    vi.spyOn(authApi, 'listUsers').mockResolvedValue([
      makeMockUser('ADMIN'),
      makeMockUser('MANAGER'),
      makeMockUser('AGENT'),
    ]);

    const managerTeam = await renderWithProviders(<AppRoutes />, {
      initialEntries: ['/team'],
      user: makeMockUser('MANAGER'),
      workspace: MOCK_WORKSPACE,
      skipBootstrap: true,
    });
    await flushAsyncUi();

    expect(managerTeam.container.textContent).toContain('Demo ADMIN');
    expect(managerTeam.container.textContent).not.toContain('Add Member');
    expect(managerTeam.container.textContent).not.toContain('Swagger');
    await managerTeam.unmount();

    const adminTeam = await renderWithProviders(<AppRoutes />, {
      initialEntries: ['/team'],
      user: makeMockUser('ADMIN'),
      workspace: MOCK_WORKSPACE,
      skipBootstrap: true,
    });
    await flushAsyncUi();

    expect(adminTeam.container.textContent).toContain('Demo ADMIN');
    expect(adminTeam.container.textContent).toContain('Add Member');
    await adminTeam.unmount();
  });
});

