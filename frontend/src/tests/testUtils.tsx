import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../components/ui/ToastProvider';
import { AuthProvider } from '../context/AuthContext';
import type {
  AuditReportSummaryDto,
  BillingSummaryDto,
  LeadDto,
  PublicUserDto,
  UserRole,
  WorkspaceDto,
} from '../types/api';

// Enable React 19 act() support in jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export const MOCK_WORKSPACE: WorkspaceDto = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'LeadPulse Demo Agency',
  slug: 'leadpulse-demo-agency',
  auditCredits: 25,
  planTier: 'PRO',
  createdAt: '2026-12-09T00:00:00.000Z',
  updatedAt: '2026-12-09T00:00:00.000Z',
};

export function makeMockUser(role: UserRole): PublicUserDto {
  const idMap: Readonly<Record<UserRole, string>> = {
    ADMIN: '11111111-1111-4111-8111-111111111111',
    MANAGER: '33333333-3333-4333-8333-333333333333',
    AGENT: '44444444-4444-4444-8444-444444444444',
  };
  return {
    id: idMap[role],
    workspaceId: MOCK_WORKSPACE.id,
    name: `Demo ${role}`,
    email: `${role.toLowerCase()}@leadpulse.local`,
    role,
    isActive: true,
    createdAt: '2026-12-09T00:00:00.000Z',
    updatedAt: '2026-12-09T00:00:00.000Z',
  };
}

export const MOCK_AUDIT_REPORT: AuditReportSummaryDto = {
  id: '99999999-9999-4999-8999-999999999999',
  leadId: '55555555-5555-4555-8555-555555555555',
  performanceScore: 54,
  seoScore: 72,
  sslValid: true,
  httpStatus: 200,
  responseTimeMs: 420,
  fromCache: false,
  rawPayload: {
    tls: {
      sslValid: true,
      sslProtocol: 'TLSv1.3',
      sslIssuer: 'Let’s Encrypt',
      sslDaysRemaining: 68,
    },
    http: {
      httpStatus: 200,
      responseTimeMs: 420,
      finalUrl: 'https://acme-school.org/',
    },
    pageSpeed: {
      performanceScore: 54,
      seoScore: 72,
      coreWebVitals: {
        fcp: '1.8 s',
        lcp: '3.2 s',
        cls: '0.04',
        tbt: '210 ms',
      },
    },
  },
  executedAt: '2026-12-10T10:00:00.000Z',
};

export const MOCK_LEAD: LeadDto = {
  id: '55555555-5555-4555-8555-555555555555',
  workspaceId: MOCK_WORKSPACE.id,
  companyName: 'Acme Academy Group',
  domain: 'acme-school.org',
  contactEmail: 'it@acme-school.org',
  status: 'AUDITED',
  score: 62,
  assignedToId: '44444444-4444-4444-8444-444444444444',
  createdById: '11111111-1111-4111-8111-111111111111',
  assignedTo: makeMockUser('AGENT'),
  latestAudit: MOCK_AUDIT_REPORT,
  createdAt: '2026-12-09T12:00:00.000Z',
  updatedAt: '2026-12-10T10:00:00.000Z',
};

export const MOCK_BILLING_SUMMARY: BillingSummaryDto = {
  workspace: MOCK_WORKSPACE,
  stripeConfigured: true,
  creditPacks: [
    {
      id: 'STARTER_50',
      name: 'Starter Audit Pack',
      description: '50 live domain audits',
      credits: 50,
      amountCents: 1900,
      currency: 'usd',
      planTier: 'PRO',
    },
    {
      id: 'GROWTH_200',
      name: 'Growth Agency Pack',
      description: '200 live domain audits',
      credits: 200,
      amountCents: 4900,
      currency: 'usd',
      planTier: 'PRO',
    },
  ],
};

export interface MountedTestApp {
  readonly container: HTMLDivElement;
  unmount(): Promise<void>;
}

export async function renderWithProviders(
  element: ReactElement,
  options: {
    readonly initialEntries?: ReadonlyArray<string>;
    readonly user?: PublicUserDto | null;
    readonly workspace?: WorkspaceDto | null;
    readonly skipBootstrap?: boolean;
  } = {},
): Promise<MountedTestApp> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root: Root = createRoot(container);

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[...(options.initialEntries ?? ['/'])]}>
          <ToastProvider>
            <AuthProvider
              initialUser={options.user ?? null}
              initialWorkspace={options.workspace ?? null}
              skipBootstrap={options.skipBootstrap ?? true}
            >
              {element}
            </AuthProvider>
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  });

  return {
    container,
    async unmount(): Promise<void> {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      queryClient.clear();
    },
  };
}

export async function flushAsyncUi(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

export function setInputValue(input: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    input instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (!setter) {
    throw new Error('Could not find native value setter on input element');
  }
  setter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

