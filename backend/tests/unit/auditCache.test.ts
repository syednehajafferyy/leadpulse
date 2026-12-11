import { LeadStatus, PlanTier } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { parseEnv } from '../../src/config/env';
import type { RedisClientLike, RedisManager } from '../../src/config/redis';
import type { LeadWithRelations, ModelsRegistry } from '../../src/models';
import {
  AUDIT_CACHE_TTL_SECONDS,
  buildAuditCacheKey,
  createAuditEngineService,
} from '../../src/services/auditEngine.service';
import type { AuthenticatedUser } from '../../src/types/express';
import { createLogger } from '../../src/utils/logger';

interface InMemoryRedisFixture {
  readonly manager: RedisManager;
  readonly store: Map<string, { value: string; expiresAtMs: number }>;
  setReady(ready: boolean): void;
  advanceTimeMs(ms: number): void;
}

function createFakeTtlRedis(initiallyReady = true): InMemoryRedisFixture {
  let ready = initiallyReady;
  let nowOffsetMs = 0;
  const store = new Map<string, { value: string; expiresAtMs: number }>();

  const currentNow = (): number => Date.now() + nowOffsetMs;

  const client: RedisClientLike = {
    get status(): string {
      return ready ? 'ready' : 'end';
    },
    connect: vi.fn(async () => {}),
    ping: vi.fn(async () => (ready ? 'PONG' : 'ERR')),
    get: vi.fn(async (key: string) => {
      if (!ready) throw new Error('Redis disconnected');
      const entry = store.get(key);
      if (!entry) return null;
      if (entry.expiresAtMs <= currentNow()) {
        store.delete(key);
        return null;
      }
      return entry.value;
    }),
    set: vi.fn(async (key: string, value: string, _mode: 'EX', ttlSeconds: number) => {
      if (!ready) throw new Error('Redis disconnected');
      store.set(key, {
        value,
        expiresAtMs: currentNow() + ttlSeconds * 1000,
      });
      return 'OK' as const;
    }),
    del: vi.fn(async (key: string) => (store.delete(key) ? 1 : 0)),
    incr: vi.fn(async () => 1),
    pexpire: vi.fn(async () => 1),
    pttl: vi.fn(async () => 60000),
    quit: vi.fn(async () => 'OK'),
    disconnect: vi.fn(),
    on: vi.fn(),
  };

  const manager: RedisManager = {
    client,
    isReady: () => ready,
    connect: vi.fn(async () => ready),
    disconnect: vi.fn(async () => {}),
    getDiagnostics: () => ({
      available: ready,
      status: ready ? 'ready' : 'disconnected',
      target: 'redis://127.0.0.1:6379',
      lastConnectedAt: null,
      lastError: ready ? null : 'ECONNREFUSED',
      lastErrorAt: null,
      diagnostic: ready ? 'ready' : 'unavailable',
    }),
    checkHealth: vi.fn(async () => ({
      available: ready,
      status: ready ? 'ready' : 'disconnected',
      target: 'redis://127.0.0.1:6379',
      lastConnectedAt: null,
      lastError: ready ? null : 'ECONNREFUSED',
      lastErrorAt: null,
      diagnostic: ready ? 'ready' : 'unavailable',
      latencyMs: ready ? 1 : null,
    })),
  };

  return {
    manager,
    store,
    setReady: (next: boolean) => {
      ready = next;
    },
    advanceTimeMs: (ms: number) => {
      nowOffsetMs += ms;
    },
  };
}

describe('AuditEngine Redis 24h cache behavior (key format, TTL, expiration, corruption, outage)', () => {
  const env = parseEnv({
    NODE_ENV: 'test',
    PORT: '4000',
    DATABASE_URL: 'postgresql://postgres:test@127.0.0.1:5432/leadpulse_test?schema=public',
    REDIS_URL: 'redis://127.0.0.1:6379',
    JWT_ACCESS_SECRET: 'audit_unit_access_secret_at_least_32_characters_01',
    JWT_REFRESH_SECRET: 'audit_unit_refresh_secret_at_least_32_characters_02',
    CORS_ORIGINS: 'http://localhost:5173',
    PAGESPEED_API_KEY: 'AIzaFakeUnitKey',
  });

  const wsId = '11111111-1111-4111-8111-111111111111';
  const leadId = '22222222-2222-4222-8222-222222222222';
  const userId = '33333333-3333-4333-8333-333333333333';
  const managerUser: AuthenticatedUser = {
    id: userId,
    email: 'manager@cache.test',
    role: 'MANAGER',
    workspaceId: wsId,
  };

  function createMockModels(initialCredits = 10) {
    let credits = initialCredits;
    const now = new Date();
    const leadRecord: LeadWithRelations = {
      id: leadId,
      workspaceId: wsId,
      companyName: 'Acme Academy',
      domain: 'acme-school.org',
      contactEmail: 'it@acme-school.org',
      status: LeadStatus.NEW,
      score: 0,
      assignedToId: userId,
      createdById: userId,
      createdAt: now,
      updatedAt: now,
      assignedTo: null,
      auditReports: [],
    };

    const models: ModelsRegistry = {
      lead: {
        listInWorkspace: vi.fn(),
        findByIdInWorkspace: vi.fn(async () => leadRecord),
        createInWorkspace: vi.fn(),
        updateInWorkspace: vi.fn(),
        deleteInWorkspace: vi.fn(),
      },
      workspace: {
        findById: vi.fn(async () => ({
          id: wsId,
          name: 'Test WS',
          slug: 'test-ws',
          auditCredits: credits,
          planTier: PlanTier.PRO,
          createdAt: now,
          updatedAt: now,
        })),
        findBySlug: vi.fn(),
        deductCreditsAtomically: vi.fn(async ({ amount }) => {
          if (credits < amount) {
            return { deducted: false, remainingCredits: credits };
          }
          credits -= amount;
          return { deducted: true, remainingCredits: credits };
        }),
        refundCreditsAtomically: vi.fn(async ({ amount }) => {
          credits += amount;
          return credits;
        }),
        overrideCredits: vi.fn(),
      },
      auditReport: {
        createAndUpdateLead: vi.fn(async (params) => ({
          id: '44444444-4444-4444-8444-444444444444',
          leadId: params.leadId,
          workspaceId: params.workspaceId,
          performanceScore: params.performanceScore,
          seoScore: params.seoScore,
          sslValid: params.sslValid,
          httpStatus: params.httpStatus,
          responseTimeMs: params.responseTimeMs,
          fromCache: params.fromCache,
          rawPayload: params.rawPayload,
          executedAt: now,
        })),
        findLatestByLeadInWorkspace: vi.fn(),
        listByLeadInWorkspace: vi.fn(),
      },
      user: {
        findByEmailWithWorkspace: vi.fn(),
        findPublicById: vi.fn(),
        findByIdWithWorkspace: vi.fn(),
        findByIdInWorkspace: vi.fn(),
        listInWorkspace: vi.fn(),
        createInWorkspace: vi.fn(),
        createWorkspaceAndAdmin: vi.fn(),
      },
      refreshToken: {
        create: vi.fn(),
        findByTokenHash: vi.fn(),
        rotateAtomically: vi.fn(),
        revokeByTokenHash: vi.fn(),
        revokeFamily: vi.fn(),
      },
      billing: {
        recordWebhookAndCreditWorkspace: vi.fn(),
        recordIgnoredWebhook: vi.fn(),
        listWebhookEventsInWorkspace: vi.fn(),
        listRecentTransactionsInWorkspace: vi.fn(),
      },
    };

    return { models, getCredits: () => credits };
  }

  it('caches under exact key audit:domain:{hostname} for 24h, serves hits with 0 credits, and recomputes after 24h expiry', async () => {
    expect(buildAuditCacheKey('Acme-School.ORG')).toBe('audit:domain:acme-school.org');
    expect(AUDIT_CACHE_TTL_SECONDS).toBe(86_400);

    const redisFixture = createFakeTtlRedis(true);
    const { models, getCredits } = createMockModels(5);
    const probeSpy = vi.fn(async () => ({
      sslValid: true,
      sslExpiresAt: '2027-06-01T00:00:00.000Z',
      sslDaysRemaining: 180,
      sslProtocol: 'TLSv1.3',
      sslIssuer: 'Let\'s Encrypt',
      sslError: null,
      httpStatus: 200,
      responseTimeMs: 420,
      finalUrl: 'https://acme-school.org/',
      redirectChain: [],
      httpError: null,
    }));
    const pageSpeedSpy = vi.fn(async () => ({
      performanceScore: 50,
      seoScore: 60,
      finalUrl: 'https://acme-school.org/',
      fetchTime: null,
      coreWebVitals: { fcp: '1.8 s', lcp: '2.9 s', cls: '0.04', tbt: '120 ms' },
    }));

    const service = createAuditEngineService({
      models,
      redis: redisFixture.manager,
      env,
      logger: createLogger({ level: 'silent' }),
      dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }],
      domainProbe: probeSpy,
      pageSpeedClient: pageSpeedSpy,
    });

    // 1. Cold miss -> live audit, writes Redis EX 86400, charges 1 credit
    const first = await service.runSingleAudit(managerUser, leadId, false);
    expect(first.fromCache).toBe(false);
    expect(first.creditCharged).toBe(1);
    expect(getCredits()).toBe(4);
    expect(redisFixture.manager.client.set).toHaveBeenCalledWith(
      'audit:domain:acme-school.org',
      expect.any(String),
      'EX',
      86_400,
    );

    // 2. Warm hit -> returns cached payload, 0 external calls, 0 credits deducted
    const second = await service.runSingleAudit(managerUser, leadId, false);
    expect(second.fromCache).toBe(true);
    expect(second.creditCharged).toBe(0);
    expect(getCredits()).toBe(4);
    expect(probeSpy).toHaveBeenCalledTimes(1);
    expect(pageSpeedSpy).toHaveBeenCalledTimes(1);

    // 3. Advance clock past 24h -> cache expires -> fresh live audit runs
    redisFixture.advanceTimeMs(86_401 * 1000);
    const afterExpiry = await service.runSingleAudit(managerUser, leadId, false);
    expect(afterExpiry.fromCache).toBe(false);
    expect(afterExpiry.creditCharged).toBe(1);
    expect(getCredits()).toBe(3);
    expect(probeSpy).toHaveBeenCalledTimes(2);
    expect(pageSpeedSpy).toHaveBeenCalledTimes(2);
  });

  it('evicts corrupted Redis cache JSON and never treats Redis unavailability as a cache hit', async () => {
    const redisFixture = createFakeTtlRedis(true);
    redisFixture.store.set('audit:domain:acme-school.org', {
      value: '{"corrupted":true}',
      expiresAtMs: Date.now() + 60_000,
    });

    const { models } = createMockModels(5);
    const service = createAuditEngineService({
      models,
      redis: redisFixture.manager,
      env,
      logger: createLogger({ level: 'silent' }),
      dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }],
      domainProbe: async () => ({
        sslValid: true,
        sslExpiresAt: null,
        sslDaysRemaining: null,
        sslProtocol: 'TLSv1.3',
        sslIssuer: null,
        sslError: null,
        httpStatus: 200,
        responseTimeMs: 300,
        finalUrl: 'https://acme-school.org/',
        redirectChain: [],
        httpError: null,
      }),
      pageSpeedClient: async () => ({
        performanceScore: 70,
        seoScore: 80,
        finalUrl: 'https://acme-school.org/',
        fetchTime: null,
        coreWebVitals: { fcp: null, lcp: null, cls: null, tbt: null },
      }),
    });

    // Corrupt cache entry must be evicted and recomputed live
    const recovered = await service.runSingleAudit(managerUser, leadId, false);
    expect(recovered.fromCache).toBe(false);
    expect(redisFixture.manager.client.del).toHaveBeenCalledWith('audit:domain:acme-school.org');

    // When Redis goes down, engine MUST NOT falsely report fromCache: true
    redisFixture.setReady(false);
    const degraded = await service.runSingleAudit(managerUser, leadId, false);
    expect(degraded.fromCache).toBe(false);
    expect(degraded.creditCharged).toBe(1);
  });
});

