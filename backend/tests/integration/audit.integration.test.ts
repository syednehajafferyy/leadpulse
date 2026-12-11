import { CreditTransactionReason, type PrismaClient } from '@prisma/client';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import type { AppEnv } from '../../src/config/env';
import type { RedisClientLike, RedisManager } from '../../src/config/redis';
import { createModels } from '../../src/models';
import { createApiV1Router } from '../../src/routes';
import { ApiError } from '../../src/utils/ApiError';
import { probeDomainHealth, type DomainHealthProbeResult } from '../../src/utils/domainProbe';
import { createLogger } from '../../src/utils/logger';
import type { PageSpeedMetrics } from '../../src/utils/pageSpeed';
import type { DnsLookupFn, ValidatedResolvedHost } from '../../src/utils/ssrf';
import {
  cleanTestDatabase,
  createTestPrismaClient,
  loadTestEnv,
} from '../helpers/testDb';

function createMockCacheRedis(): {
  manager: RedisManager;
  store: Map<string, string>;
  clear: () => void;
} {
  const store = new Map<string, string>();
  const counters = new Map<string, number>();
  const client: RedisClientLike = {
    status: 'ready',
    connect: vi.fn(async () => {}),
    ping: vi.fn(async () => 'PONG'),
    get: vi.fn(async (key: string) => store.get(key) ?? null),
    set: vi.fn(async (key: string, value: string, _mode: 'EX', _ttl: number) => {
      store.set(key, value);
      return 'OK' as const;
    }),
    del: vi.fn(async (key: string) => (store.delete(key) ? 1 : 0)),
    incr: vi.fn(async (key: string) => {
      const nextVal = (counters.get(key) ?? 0) + 1;
      counters.set(key, nextVal);
      return nextVal;
    }),
    pexpire: vi.fn(async () => 1),
    pttl: vi.fn(async () => 60000),
    quit: vi.fn(async () => 'OK'),
    disconnect: vi.fn(),
    on: vi.fn(),
  };

  const manager: RedisManager = {
    client,
    isReady: () => true,
    connect: vi.fn(async () => true),
    disconnect: vi.fn(async () => {}),
    getDiagnostics: () => ({
      available: true,
      status: 'ready',
      target: 'redis://127.0.0.1:6379',
      lastConnectedAt: new Date().toISOString(),
      lastError: null,
      lastErrorAt: null,
      diagnostic: 'Mock Redis active for integration tests',
    }),
    checkHealth: vi.fn(async () => ({
      available: true,
      status: 'ready',
      target: 'redis://127.0.0.1:6379',
      lastConnectedAt: new Date().toISOString(),
      lastError: null,
      lastErrorAt: null,
      diagnostic: 'Mock Redis active for integration tests',
      latencyMs: 1,
    })),
  };

  return {
    manager,
    store,
    clear: () => {
      store.clear();
      counters.clear();
    },
  };
}

describe('Phase 5 Integration Suite — Domain Audit Engine, SSRF, Redis Cache, Credits & Bulk Audits (leadpulse_test)', () => {
  let env: AppEnv;
  let prisma: PrismaClient;
  let app: Express;
  let mockRedis: ReturnType<typeof createMockCacheRedis>;

  let dnsLookupImpl: DnsLookupFn;
  let domainProbeImpl: (target: ValidatedResolvedHost) => Promise<DomainHealthProbeResult>;
  let pageSpeedImpl: (hostname: string) => Promise<PageSpeedMetrics>;

  let adminAToken: string;
  let managerAToken: string;
  let agentAToken: string;
  let adminBToken: string;
  let workspaceAId: string;
  let agentAId: string;
  let leadAssignedId: string;
  let leadUnassignedId: string;
  let leadWorkspaceBId: string;

  const defaultProbeResult: DomainHealthProbeResult = {
    sslValid: true,
    sslExpiresAt: '2027-08-01T00:00:00.000Z',
    sslDaysRemaining: 230,
    sslProtocol: 'TLSv1.3',
    sslIssuer: 'Let\'s Encrypt',
    sslError: null,
    httpStatus: 200,
    responseTimeMs: 950,
    finalUrl: 'https://acme-school.org/',
    redirectChain: [],
    httpError: null,
  };

  const defaultPageSpeedResult: PageSpeedMetrics = {
    performanceScore: 40,
    seoScore: 60,
    finalUrl: 'https://acme-school.org/',
    fetchTime: '2026-12-11T06:00:00.000Z',
    coreWebVitals: {
      fcp: '2.1 s',
      lcp: '3.4 s',
      cls: '0.05',
      tbt: '210 ms',
    },
  };

  beforeAll(() => {
    env = loadTestEnv({
      RATE_LIMIT_ENABLED: 'false',
      PAGESPEED_API_KEY: 'AIzaIntegrationMockKey',
    });
    prisma = createTestPrismaClient(env);
    const models = createModels(prisma);
    mockRedis = createMockCacheRedis();
    const silentLogger = createLogger({ level: 'silent' });

    const apiRouter = createApiV1Router({
      env,
      models,
      redis: mockRedis.manager,
      logger: silentLogger,
      auditOverrides: {
        dnsLookup: (hostname) => dnsLookupImpl(hostname),
        domainProbe: (target) => domainProbeImpl(target),
        pageSpeedClient: (hostname) => pageSpeedImpl(hostname),
      },
    });

    app = createApp({
      env,
      redis: mockRedis.manager,
      logger: silentLogger,
      apiRouter,
    });
  });

  beforeEach(async () => {
    await cleanTestDatabase(prisma, env.DATABASE_URL);
    mockRedis.clear();
    vi.clearAllMocks();

    dnsLookupImpl = vi.fn(async () => [{ address: '93.184.216.34', family: 4 }]);
    domainProbeImpl = vi.fn(async () => defaultProbeResult);
    pageSpeedImpl = vi.fn(async () => defaultPageSpeedResult);

    // Workspace A: ADMIN, MANAGER, AGENT
    const regA = await request(app).post('/api/v1/auth/register').send({
      name: 'Audit Admin A',
      email: 'admin-a@audit.test',
      password: 'Password123!',
      workspaceName: 'Audit Agency A',
    });
    adminAToken = regA.body.data.accessToken as string;
    workspaceAId = regA.body.data.workspace.id as string;

    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        name: 'Audit Manager A',
        email: 'manager-a@audit.test',
        password: 'Password123!',
        role: 'MANAGER',
      });

    const createdAgent = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        name: 'Audit Agent A',
        email: 'agent-a@audit.test',
        password: 'Password123!',
        role: 'AGENT',
      });
    agentAId = createdAgent.body.data.id as string;

    managerAToken = (
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'manager-a@audit.test', password: 'Password123!' })
    ).body.data.accessToken as string;

    agentAToken = (
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'agent-a@audit.test', password: 'Password123!' })
    ).body.data.accessToken as string;

    // Workspace B
    const regB = await request(app).post('/api/v1/auth/register').send({
      name: 'Audit Admin B',
      email: 'admin-b@audit.test',
      password: 'Password123!',
      workspaceName: 'Audit Agency B',
    });
    adminBToken = regB.body.data.accessToken as string;

    // Leads
    leadAssignedId = (
      await request(app)
        .post('/api/v1/leads')
        .set('Authorization', `Bearer ${managerAToken}`)
        .send({
          companyName: 'Acme Academy',
          domain: 'acme-school.org',
          contactEmail: 'it@acme-school.org',
          assignedToId: agentAId,
        })
    ).body.data.id as string;

    leadUnassignedId = (
      await request(app)
        .post('/api/v1/leads')
        .set('Authorization', `Bearer ${managerAToken}`)
        .send({
          companyName: 'Beacon Health',
          domain: 'beacon-health.org',
          contactEmail: 'ops@beacon-health.org',
        })
    ).body.data.id as string;

    leadWorkspaceBId = (
      await request(app)
        .post('/api/v1/leads')
        .set('Authorization', `Bearer ${adminBToken}`)
        .send({
          companyName: 'Tenant B Corp',
          domain: 'tenant-b.org',
          contactEmail: 'cto@tenant-b.org',
        })
    ).body.data.id as string;
  });

  afterAll(async () => {
    await cleanTestDatabase(prisma, env.DATABASE_URL);
    await prisma.$disconnect();
  });

  it('executes live audit -> caches 24h in Redis -> serves warm hit with 0 credits -> enforces role-gated forceRefresh', async () => {
    // 1. Live audit by assigned AGENT -> 200, 1 credit deducted (10 -> 9), Lead updated to AUDITED
    const liveRes = await request(app)
      .post(`/api/v1/leads/${leadAssignedId}/run-audit`)
      .set('Authorization', `Bearer ${agentAToken}`);

    expect(liveRes.status).toBe(200);
    expect(liveRes.body.success).toBe(true);
    expect(liveRes.body.data.fromCache).toBe(false);
    expect(liveRes.body.data.creditCharged).toBe(1);
    expect(liveRes.body.data.remainingCredits).toBe(9);
    // perf=40 (24) + seo=60 (14) + sslValid=true (0) + 950ms (5) = 43
    expect(liveRes.body.data.opportunityScore).toBe(43);
    expect(liveRes.body.data.status).toBe('AUDITED');
    expect(mockRedis.store.has('audit:domain:acme-school.org')).toBe(true);

    const updatedLead = await prisma.lead.findUnique({ where: { id: leadAssignedId } });
    expect(updatedLead?.status).toBe('AUDITED');
    expect(updatedLead?.score).toBe(43);

    // 2. Immediate repeat audit -> Redis cache hit (fromCache=true, 0 credits deducted, external clients NOT called again)
    const cachedRes = await request(app)
      .post(`/api/v1/leads/${leadAssignedId}/run-audit`)
      .set('Authorization', `Bearer ${agentAToken}`);

    expect(cachedRes.status).toBe(200);
    expect(cachedRes.body.data.fromCache).toBe(true);
    expect(cachedRes.body.data.creditCharged).toBe(0);
    expect(cachedRes.body.data.remainingCredits).toBe(9);
    expect(pageSpeedImpl).toHaveBeenCalledTimes(1);
    expect(domainProbeImpl).toHaveBeenCalledTimes(1);

    // 3. AGENT attempting ?forceRefresh=true -> 403 FORBIDDEN (0 credits deducted)
    const agentForce = await request(app)
      .post(`/api/v1/leads/${leadAssignedId}/run-audit?forceRefresh=true`)
      .set('Authorization', `Bearer ${agentAToken}`);
    expect(agentForce.status).toBe(403);
    expect(agentForce.body.error.code).toBe('FORBIDDEN');

    // 4. MANAGER running ?forceRefresh=true -> bypasses cache, charges 1 credit (9 -> 8)
    const managerForce = await request(app)
      .post(`/api/v1/leads/${leadAssignedId}/run-audit?forceRefresh=true`)
      .set('Authorization', `Bearer ${managerAToken}`);
    expect(managerForce.status).toBe(200);
    expect(managerForce.body.data.fromCache).toBe(false);
    expect(managerForce.body.data.creditCharged).toBe(1);
    expect(managerForce.body.data.remainingCredits).toBe(8);
    expect(pageSpeedImpl).toHaveBeenCalledTimes(2);
  });

  it('refunds credits atomically on upstream 502 PageSpeed failure and blocks SSRF/redirect attacks without losing credits', async () => {
    // 1. PageSpeed 502 failure -> credit deducted and immediately refunded (net balance remains 10)
    pageSpeedImpl = vi.fn(async () => {
      throw ApiError.badGateway('PageSpeed unavailable', 'UPSTREAM_PAGESPEED_ERROR');
    });

    const failedRes = await request(app)
      .post(`/api/v1/leads/${leadAssignedId}/run-audit`)
      .set('Authorization', `Bearer ${managerAToken}`);
    expect(failedRes.status).toBe(502);
    expect(failedRes.body.error.code).toBe('UPSTREAM_PAGESPEED_ERROR');

    const wsAfter502 = await prisma.workspace.findUnique({ where: { id: workspaceAId } });
    expect(wsAfter502?.auditCredits).toBe(10);

    const ledger = await prisma.creditTransaction.findMany({
      where: { workspaceId: workspaceAId },
      orderBy: { createdAt: 'asc' },
    });
    const reasons = ledger.map((tx) => tx.reason);
    expect(reasons).toContain(CreditTransactionReason.AUDIT_EXECUTION);
    expect(reasons).toContain(CreditTransactionReason.AUDIT_REFUND);

    // 2. DNS resolves to AWS metadata IP 169.254.169.254 -> 400 SSRF_BLOCKED before deducting credits
    dnsLookupImpl = vi.fn(async () => [{ address: '169.254.169.254', family: 4 }]);
    const ssrfRes = await request(app)
      .post(`/api/v1/leads/${leadAssignedId}/run-audit`)
      .set('Authorization', `Bearer ${managerAToken}`);
    expect(ssrfRes.status).toBe(400);
    expect(ssrfRes.body.error.code).toBe('SSRF_BLOCKED');

    // 3. Redirect attack to 127.0.0.1 inside domainProbe -> 400 SSRF_BLOCKED and credit refunded cleanly
    dnsLookupImpl = vi.fn(async () => [{ address: '93.184.216.34', family: 4 }]);
    pageSpeedImpl = vi.fn(async () => defaultPageSpeedResult);
    domainProbeImpl = vi.fn(async (target) =>
      probeDomainHealth(target, {
        dnsLookup: dnsLookupImpl,
        tlsProbeImpl: async () => ({
          sslValid: true,
          sslExpiresAt: null,
          sslDaysRemaining: null,
          sslProtocol: 'TLSv1.3',
          sslIssuer: null,
          sslError: null,
        }),
        singleHttpHopImpl: async () => ({
          statusCode: 302,
          locationHeader: 'http://127.0.0.1:6379/',
          elapsedMs: 10,
        }),
      }),
    );

    const redirectSsrfRes = await request(app)
      .post(`/api/v1/leads/${leadAssignedId}/run-audit`)
      .set('Authorization', `Bearer ${managerAToken}`);
    expect(redirectSsrfRes.status).toBe(400);
    expect(redirectSsrfRes.body.error.code).toBe('SSRF_BLOCKED');

    const wsAfterSsrf = await prisma.workspace.findUnique({ where: { id: workspaceAId } });
    expect(wsAfterSsrf?.auditCredits).toBe(10);
  });

  it('prevents concurrent overspending and duplicate double-charges with atomic PostgreSQL credits', async () => {
    // Slow PageSpeed slightly to force genuine concurrency overlap
    pageSpeedImpl = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 120));
      return defaultPageSpeedResult;
    });

    // Scenario A: 1 credit left + 2 concurrent audits on the SAME domain -> coalesced, strictly 1 credit deducted!
    await prisma.workspace.update({
      where: { id: workspaceAId },
      data: { auditCredits: 1 },
    });

    const [dup1, dup2] = await Promise.all([
      request(app)
        .post(`/api/v1/leads/${leadAssignedId}/run-audit`)
        .set('Authorization', `Bearer ${managerAToken}`),
      request(app)
        .post(`/api/v1/leads/${leadAssignedId}/run-audit`)
        .set('Authorization', `Bearer ${managerAToken}`),
    ]);

    expect(dup1.status).toBe(200);
    expect(dup2.status).toBe(200);
    expect(pageSpeedImpl).toHaveBeenCalledTimes(1);
    const totalChargedDup =
      (dup1.body.data.creditCharged as number) + (dup2.body.data.creditCharged as number);
    expect(totalChargedDup).toBe(1);
    expect((await prisma.workspace.findUnique({ where: { id: workspaceAId } }))?.auditCredits).toBe(
      0,
    );

    // Scenario B: 1 credit left + 2 concurrent live audits on DIFFERENT domains -> strictly 1 succeeds, 1 gets 403 INSUFFICIENT_CREDITS, balance NEVER goes negative!
    mockRedis.clear();
    await prisma.workspace.update({
      where: { id: workspaceAId },
      data: { auditCredits: 1 },
    });

    const [diff1, diff2] = await Promise.all([
      request(app)
        .post(`/api/v1/leads/${leadAssignedId}/run-audit`)
        .set('Authorization', `Bearer ${managerAToken}`),
      request(app)
        .post(`/api/v1/leads/${leadUnassignedId}/run-audit`)
        .set('Authorization', `Bearer ${managerAToken}`),
    ]);

    const statuses = [diff1.status, diff2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 403]);
    const rejected = diff1.status === 403 ? diff1 : diff2;
    expect(rejected.body.error.code).toBe('INSUFFICIENT_CREDITS');

    const finalWs = await prisma.workspace.findUnique({ where: { id: workspaceAId } });
    expect(finalWs?.auditCredits).toBe(0);
  });

  it('enforces RBAC, workspace isolation, bulk validation limits, and partial-failure reporting on bulk-audit', async () => {
    // Workspace isolation & AGENT scoping on single audit
    expect(
      (
        await request(app)
          .post(`/api/v1/leads/${leadWorkspaceBId}/run-audit`)
          .set('Authorization', `Bearer ${adminAToken}`)
      ).status,
    ).toBe(404);

    expect(
      (
        await request(app)
          .post(`/api/v1/leads/${leadUnassignedId}/run-audit`)
          .set('Authorization', `Bearer ${agentAToken}`)
      ).status,
    ).toBe(403);

    // Bulk audit forbidden for AGENT
    expect(
      (
        await request(app)
          .post('/api/v1/leads/bulk-audit')
          .set('Authorization', `Bearer ${agentAToken}`)
          .send({ leadIds: [leadAssignedId] })
      ).status,
    ).toBe(403);

    // Bulk audit validation: empty array or > 10 IDs -> 422
    expect(
      (
        await request(app)
          .post('/api/v1/leads/bulk-audit')
          .set('Authorization', `Bearer ${managerAToken}`)
          .send({ leadIds: [] })
      ).status,
    ).toBe(422);

    const elevenIds = Array.from(
      { length: 11 },
      (_, idx) => `550e8400-e29b-41d4-a716-4466554400${String(idx).padStart(2, '0')}`,
    );
    expect(
      (
        await request(app)
          .post('/api/v1/leads/bulk-audit')
          .set('Authorization', `Bearer ${managerAToken}`)
          .send({ leadIds: elevenIds })
      ).status,
    ).toBe(422);

    // Bulk audit with 2 valid Workspace A leads + 1 cross-workspace Workspace B lead -> partial success isolated cleanly
    const bulkRes = await request(app)
      .post('/api/v1/leads/bulk-audit')
      .set('Authorization', `Bearer ${managerAToken}`)
      .send({
        leadIds: [leadAssignedId, leadUnassignedId, leadWorkspaceBId],
      });

    expect(bulkRes.status).toBe(200);
    expect(bulkRes.body.data.total).toBe(3);
    expect(bulkRes.body.data.succeeded).toBe(2);
    expect(bulkRes.body.data.failed).toBe(1);

    const failedItem = (
      bulkRes.body.data.results as Array<{
        leadId: string;
        success: boolean;
        error?: { statusCode: number; code: string };
      }>
    ).find((r) => r.leadId === leadWorkspaceBId);
    expect(failedItem?.success).toBe(false);
    expect(failedItem?.error?.statusCode).toBe(404);
    expect(failedItem?.error?.code).toBe('LEAD_NOT_FOUND');
  });

  it('enforces audit quota rate limiting (429) on /run-audit when enabled', async () => {
    const rateLimitedEnv = loadTestEnv({
      RATE_LIMIT_ENABLED: 'true',
      PAGESPEED_API_KEY: 'AIzaIntegrationMockKey',
    });
    const models = createModels(prisma);
    const localRedis = createMockCacheRedis();
    const silentLogger = createLogger({ level: 'silent' });
    const apiRouter = createApiV1Router({
      env: rateLimitedEnv,
      models,
      redis: localRedis.manager,
      logger: silentLogger,
      auditOverrides: {
        dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }],
        domainProbe: async () => defaultProbeResult,
        pageSpeedClient: async () => defaultPageSpeedResult,
      },
    });
    const limitedApp = createApp({
      env: rateLimitedEnv,
      redis: localRedis.manager,
      logger: silentLogger,
      apiRouter,
    });

    for (let i = 0; i < 15; i += 1) {
      const res = await request(limitedApp)
        .post(`/api/v1/leads/${leadAssignedId}/run-audit`)
        .set('Authorization', `Bearer ${managerAToken}`);
      expect(res.status).toBe(200);
    }

    const throttled = await request(limitedApp)
      .post(`/api/v1/leads/${leadAssignedId}/run-audit`)
      .set('Authorization', `Bearer ${managerAToken}`);
    expect(throttled.status).toBe(429);
    expect(throttled.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
    expect(Number(throttled.headers['retry-after'])).toBeGreaterThanOrEqual(1);
  });
});

