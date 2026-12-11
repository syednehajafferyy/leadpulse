import type { Prisma } from '@prisma/client';
import type { Logger } from 'pino';
import type { AppEnv } from '../config/env';
import type { RedisManager } from '../config/redis';
import {
  toAuditReportSummaryDto,
  type AuditReportSummaryDto,
  type ModelsRegistry,
} from '../models';
import {
  cachedAuditPayloadSchema,
  type BulkAuditBody,
  type CachedAuditPayload,
} from '../schemas/audit.schema';
import type { AuthenticatedUser } from '../types/express';
import { ApiError } from '../utils/ApiError';
import {
  probeDomainHealth,
  type DomainHealthProbeResult,
} from '../utils/domainProbe';
import { logger as defaultLogger } from '../utils/logger';
import {
  fetchPageSpeedInsights,
  type PageSpeedMetrics,
} from '../utils/pageSpeed';
import { calculateOpportunityScore } from '../utils/scoring';
import {
  defaultDnsLookup,
  resolveAndValidateHost,
  type DnsLookupFn,
  type ValidatedResolvedHost,
} from '../utils/ssrf';
import { assertLeadAccess } from './lead.service';

export const AUDIT_CACHE_TTL_SECONDS = 86_400; // 24 hours
export const BULK_AUDIT_CONCURRENCY = 3;

export function buildAuditCacheKey(hostname: string): string {
  return `audit:domain:${hostname.trim().toLowerCase()}`;
}

export interface AuditExecutionResult {
  readonly leadId: string;
  readonly domain: string;
  readonly opportunityScore: number;
  readonly status: 'AUDITED';
  readonly fromCache: boolean;
  readonly creditCharged: number;
  readonly remainingCredits: number;
  readonly durationMs: number;
  readonly report: AuditReportSummaryDto;
}

export interface BulkAuditItemResult {
  readonly leadId: string;
  readonly success: boolean;
  readonly data?: AuditExecutionResult;
  readonly error?: {
    readonly statusCode: number;
    readonly code: string;
    readonly message: string;
  };
}

export interface BulkAuditSummaryResult {
  readonly total: number;
  readonly succeeded: number;
  readonly failed: number;
  readonly results: BulkAuditItemResult[];
}

export interface AuditEngineDependencies {
  readonly models: ModelsRegistry;
  readonly redis: RedisManager;
  readonly env: AppEnv;
  readonly logger?: Logger;
  readonly dnsLookup?: DnsLookupFn;
  readonly domainProbe?: (
    target: ValidatedResolvedHost,
  ) => Promise<DomainHealthProbeResult>;
  readonly pageSpeedClient?: (hostname: string) => Promise<PageSpeedMetrics>;
}

function toJsonPayload(
  payload: CachedAuditPayload,
  meta: { readonly cacheKey: string; readonly fromCache: boolean },
): Prisma.InputJsonObject {
  return {
    cacheKey: meta.cacheKey,
    fromCache: meta.fromCache,
    hostname: payload.hostname,
    auditedAt: payload.auditedAt,
    tls: {
      sslValid: payload.sslValid,
      sslExpiresAt: payload.sslExpiresAt,
      sslDaysRemaining: payload.sslDaysRemaining,
      sslProtocol: payload.sslProtocol,
      sslIssuer: payload.sslIssuer,
      sslError: payload.sslError,
    },
    http: {
      httpStatus: payload.httpStatus,
      responseTimeMs: payload.responseTimeMs,
      finalUrl: payload.finalUrl,
      redirectChain: [...payload.redirectChain],
      httpError: payload.httpError,
    },
    pageSpeed: {
      performanceScore: payload.performanceScore,
      seoScore: payload.seoScore,
      coreWebVitals: { ...payload.coreWebVitals },
    },
    scoring: { ...payload.scoreBreakdown },
  };
}

export function createAuditEngineService(deps: AuditEngineDependencies) {
  const { models, redis, env } = deps;
  const log = deps.logger ?? defaultLogger;
  const dnsLookup = deps.dnsLookup ?? defaultDnsLookup;
  const domainProbe =
    deps.domainProbe ??
    ((target: ValidatedResolvedHost) =>
      probeDomainHealth(target, { dnsLookup }));
  const pageSpeedClient =
    deps.pageSpeedClient ??
    ((hostname: string) =>
      fetchPageSpeedInsights(hostname, {
        apiKey: env.PAGESPEED_API_KEY,
      }));

  // Single-flight coalescing map prevents duplicate external calls & double credit charges
  // when concurrent requests hit the exact same workspace + domain simultaneously.
  const inFlightAudits = new Map<
    string,
    Promise<{ readonly payload: CachedAuditPayload; readonly remainingCredits: number }>
  >();

  async function tryReadCache(cacheKey: string): Promise<CachedAuditPayload | null> {
    if (!redis.isReady()) {
      return null;
    }

    try {
      const raw = await redis.client.get(cacheKey);
      if (!raw) {
        return null;
      }

      const parsedJson: unknown = JSON.parse(raw);
      const validated = cachedAuditPayloadSchema.safeParse(parsedJson);
      if (!validated.success) {
        log.warn(
          { cacheKey },
          'Corrupted audit cache payload detected in Redis; deleting key and recomputing',
        );
        await redis.client.del(cacheKey).catch(() => undefined);
        return null;
      }

      return validated.data;
    } catch (err: unknown) {
      log.warn(
        {
          cacheKey,
          error: err instanceof Error ? err.message : String(err),
        },
        'Redis cache read failed; falling through to live audit without treating as cache hit',
      );
      return null;
    }
  }

  async function tryWriteCache(
    cacheKey: string,
    payload: CachedAuditPayload,
  ): Promise<void> {
    if (!redis.isReady()) {
      log.warn(
        { cacheKey, redisStatus: redis.getDiagnostics().status },
        'Redis unavailable; skipping 24h audit cache write',
      );
      return;
    }

    try {
      await redis.client.set(
        cacheKey,
        JSON.stringify(payload),
        'EX',
        AUDIT_CACHE_TTL_SECONDS,
      );
    } catch (err: unknown) {
      log.warn(
        {
          cacheKey,
          error: err instanceof Error ? err.message : String(err),
        },
        'Failed to store audit payload in Redis cache',
      );
    }
  }

  async function executeLiveAuditWithCreditAccounting(params: {
    readonly authUser: AuthenticatedUser;
    readonly leadId: string;
    readonly validatedHost: ValidatedResolvedHost;
    readonly cacheKey: string;
  }): Promise<{ readonly payload: CachedAuditPayload; readonly remainingCredits: number }> {
    const deduction = await models.workspace.deductCreditsAtomically({
      workspaceId: params.authUser.workspaceId,
      userId: params.authUser.id,
      amount: 1,
      referenceId: params.leadId,
    });

    if (!deduction.deducted) {
      throw ApiError.forbidden(
        'Insufficient workspace audit credits. Please upgrade your plan to continue running audits.',
        'INSUFFICIENT_CREDITS',
      );
    }

    try {
      const [probeResult, pageSpeedResult] = await Promise.all([
        domainProbe(params.validatedHost),
        pageSpeedClient(params.validatedHost.hostname),
      ]);

      const scoreBreakdown = calculateOpportunityScore({
        performanceScore: pageSpeedResult.performanceScore,
        seoScore: pageSpeedResult.seoScore,
        sslValid: probeResult.sslValid,
        responseTimeMs: probeResult.responseTimeMs,
      });

      const payload: CachedAuditPayload = {
        hostname: params.validatedHost.hostname,
        performanceScore: pageSpeedResult.performanceScore,
        seoScore: pageSpeedResult.seoScore,
        sslValid: probeResult.sslValid,
        sslExpiresAt: probeResult.sslExpiresAt,
        sslDaysRemaining: probeResult.sslDaysRemaining,
        sslProtocol: probeResult.sslProtocol,
        sslIssuer: probeResult.sslIssuer,
        sslError: probeResult.sslError,
        httpStatus: probeResult.httpStatus,
        responseTimeMs: probeResult.responseTimeMs,
        finalUrl: probeResult.finalUrl,
        redirectChain: [...probeResult.redirectChain],
        httpError: probeResult.httpError,
        opportunityScore: scoreBreakdown.score,
        scoreBreakdown,
        coreWebVitals: { ...pageSpeedResult.coreWebVitals },
        auditedAt: new Date().toISOString(),
      };

      await tryWriteCache(params.cacheKey, payload);

      return {
        payload,
        remainingCredits: deduction.remainingCredits,
      };
    } catch (err: unknown) {
      // Compensating atomic refund on external/upstream failure so credits are never lost
      try {
        await models.workspace.refundCreditsAtomically({
          workspaceId: params.authUser.workspaceId,
          userId: params.authUser.id,
          amount: 1,
          referenceId: params.leadId,
        });
      } catch (refundErr: unknown) {
        log.error(
          {
            workspaceId: params.authUser.workspaceId,
            leadId: params.leadId,
            error: refundErr instanceof Error ? refundErr.message : String(refundErr),
          },
          'Critical: failed to refund audit credit after upstream audit failure',
        );
      }

      throw err;
    }
  }

  async function runSingleAudit(
    authUser: AuthenticatedUser,
    leadId: string,
    forceRefresh = false,
  ): Promise<AuditExecutionResult> {
    const startedAt = Date.now();

    // 1. Workspace isolation + AGENT assignment enforcement
    const lead = await models.lead.findByIdInWorkspace(leadId, authUser.workspaceId);
    const accessibleLead = assertLeadAccess(lead, authUser);

    // 2. Role-gated cache bypass check (ADMIN & MANAGER only)
    if (forceRefresh && authUser.role === 'AGENT') {
      throw ApiError.forbidden(
        'Only ADMIN or MANAGER can force-refresh cached domain audits',
        'FORBIDDEN',
      );
    }

    // 3. Mandatory SSRF + DNS validation (never rely on stored hostname alone)
    const validatedHost = await resolveAndValidateHost(accessibleLead.domain, dnsLookup);
    const cacheKey = buildAuditCacheKey(validatedHost.hostname);

    // 4. 24-hour Redis cache check (skipped on forceRefresh=true)
    if (!forceRefresh) {
      const cached = await tryReadCache(cacheKey);
      if (cached) {
        const report = await models.auditReport.createAndUpdateLead({
          leadId: accessibleLead.id,
          workspaceId: authUser.workspaceId,
          performanceScore: cached.performanceScore,
          seoScore: cached.seoScore,
          sslValid: cached.sslValid,
          httpStatus: cached.httpStatus,
          responseTimeMs: cached.responseTimeMs,
          fromCache: true,
          opportunityScore: cached.opportunityScore,
          rawPayload: toJsonPayload(cached, { cacheKey, fromCache: true }),
        });

        const workspace = await models.workspace.findById(authUser.workspaceId);

        return {
          leadId: accessibleLead.id,
          domain: validatedHost.hostname,
          opportunityScore: cached.opportunityScore,
          status: 'AUDITED',
          fromCache: true,
          creditCharged: 0,
          remainingCredits: workspace?.auditCredits ?? 0,
          durationMs: Math.max(0, Date.now() - startedAt),
          report: toAuditReportSummaryDto(report),
        };
      }
    }

    // 5. Single-flight deduplication for concurrent live requests on same workspace + domain
    const flightKey = `${authUser.workspaceId}:${validatedHost.hostname}:${forceRefresh ? 'force' : 'normal'}`;
    const existingFlight = inFlightAudits.get(flightKey);

    if (existingFlight) {
      const shared = await existingFlight;
      const report = await models.auditReport.createAndUpdateLead({
        leadId: accessibleLead.id,
        workspaceId: authUser.workspaceId,
        performanceScore: shared.payload.performanceScore,
        seoScore: shared.payload.seoScore,
        sslValid: shared.payload.sslValid,
        httpStatus: shared.payload.httpStatus,
        responseTimeMs: shared.payload.responseTimeMs,
        fromCache: true,
        opportunityScore: shared.payload.opportunityScore,
        rawPayload: toJsonPayload(shared.payload, { cacheKey, fromCache: true }),
      });

      const workspace = await models.workspace.findById(authUser.workspaceId);

      return {
        leadId: accessibleLead.id,
        domain: validatedHost.hostname,
        opportunityScore: shared.payload.opportunityScore,
        status: 'AUDITED',
        fromCache: true,
        creditCharged: 0,
        remainingCredits: workspace?.auditCredits ?? shared.remainingCredits,
        durationMs: Math.max(0, Date.now() - startedAt),
        report: toAuditReportSummaryDto(report),
      };
    }

    const livePromise = executeLiveAuditWithCreditAccounting({
      authUser,
      leadId: accessibleLead.id,
      validatedHost,
      cacheKey,
    });

    inFlightAudits.set(flightKey, livePromise);

    let liveResult: { readonly payload: CachedAuditPayload; readonly remainingCredits: number };
    try {
      liveResult = await livePromise;
    } finally {
      inFlightAudits.delete(flightKey);
    }

    const report = await models.auditReport.createAndUpdateLead({
      leadId: accessibleLead.id,
      workspaceId: authUser.workspaceId,
      performanceScore: liveResult.payload.performanceScore,
      seoScore: liveResult.payload.seoScore,
      sslValid: liveResult.payload.sslValid,
      httpStatus: liveResult.payload.httpStatus,
      responseTimeMs: liveResult.payload.responseTimeMs,
      fromCache: false,
      opportunityScore: liveResult.payload.opportunityScore,
      rawPayload: toJsonPayload(liveResult.payload, { cacheKey, fromCache: false }),
    });

    return {
      leadId: accessibleLead.id,
      domain: validatedHost.hostname,
      opportunityScore: liveResult.payload.opportunityScore,
      status: 'AUDITED',
      fromCache: false,
      creditCharged: 1,
      remainingCredits: liveResult.remainingCredits,
      durationMs: Math.max(0, Date.now() - startedAt),
      report: toAuditReportSummaryDto(report),
    };
  }

  async function runBulkAudit(
    authUser: AuthenticatedUser,
    body: BulkAuditBody,
  ): Promise<BulkAuditSummaryResult> {
    if (authUser.role !== 'ADMIN' && authUser.role !== 'MANAGER') {
      throw ApiError.forbidden('Only ADMIN or MANAGER can execute bulk audits', 'FORBIDDEN');
    }

    const leadIds = body.leadIds;
    const results: BulkAuditItemResult[] = new Array<BulkAuditItemResult>(leadIds.length);
    let cursor = 0;

    const worker = async (): Promise<void> => {
      while (cursor < leadIds.length) {
        const index = cursor;
        cursor += 1;
        const currentLeadId = leadIds[index];
        if (!currentLeadId) continue;

        try {
          const data = await runSingleAudit(authUser, currentLeadId, body.forceRefresh);
          results[index] = {
            leadId: currentLeadId,
            success: true,
            data,
          };
        } catch (err: unknown) {
          if (err instanceof ApiError) {
            results[index] = {
              leadId: currentLeadId,
              success: false,
              error: {
                statusCode: err.statusCode,
                code: err.code,
                message: err.message,
              },
            };
          } else {
            results[index] = {
              leadId: currentLeadId,
              success: false,
              error: {
                statusCode: 500,
                code: 'INTERNAL_SERVER_ERROR',
                message: 'Unexpected error while auditing lead',
              },
            };
          }
        }
      }
    };

    const workerCount = Math.min(BULK_AUDIT_CONCURRENCY, leadIds.length);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));

    const succeeded = results.filter((r) => r.success).length;
    const failed = results.length - succeeded;

    return {
      total: results.length,
      succeeded,
      failed,
      results,
    };
  }

  return {
    runSingleAudit,
    runBulkAudit,
  };
}

export type AuditEngineService = ReturnType<typeof createAuditEngineService>;

