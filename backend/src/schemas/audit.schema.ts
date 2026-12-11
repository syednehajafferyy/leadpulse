import { z } from 'zod';

const queryBooleanSchema = z.preprocess((value: unknown) => {
  if (value === undefined || value === '') return false;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0') return false;
  }
  return value;
}, z.boolean().default(false));

export const runAuditQuerySchema = z
  .object({
    forceRefresh: queryBooleanSchema,
  })
  .strict();

export const MAX_BULK_AUDIT_LEADS = 10;

export const bulkAuditBodySchema = z
  .object({
    leadIds: z
      .array(z.string().uuid('Each leadId must be a valid UUID'))
      .min(1, 'At least one leadId is required')
      .max(
        MAX_BULK_AUDIT_LEADS,
        `At most ${MAX_BULK_AUDIT_LEADS} leads can be audited per bulk request`,
      )
      .transform((ids) => Array.from(new Set(ids))),
    forceRefresh: z.boolean().default(false),
  })
  .strict();

export const cachedAuditPayloadSchema = z.object({
  hostname: z.string().min(1),
  performanceScore: z.number().int().min(0).max(100),
  seoScore: z.number().int().min(0).max(100),
  sslValid: z.boolean(),
  sslExpiresAt: z.string().nullable(),
  sslDaysRemaining: z.number().int().nullable(),
  sslProtocol: z.string().nullable(),
  sslIssuer: z.string().nullable(),
  sslError: z.string().nullable(),
  httpStatus: z.number().int().nullable(),
  responseTimeMs: z.number().int().min(0),
  finalUrl: z.string(),
  redirectChain: z.array(z.string()),
  httpError: z.string().nullable(),
  opportunityScore: z.number().int().min(0).max(100),
  scoreBreakdown: z.object({
    score: z.number().int().min(0).max(100),
    performanceDeficitPoints: z.number(),
    seoDeficitPoints: z.number(),
    sslPenaltyPoints: z.number(),
    latencyPenaltyPoints: z.number(),
  }),
  coreWebVitals: z.object({
    fcp: z.string().nullable(),
    lcp: z.string().nullable(),
    cls: z.string().nullable(),
    tbt: z.string().nullable(),
  }),
  auditedAt: z.string(),
});

export type RunAuditQuery = z.infer<typeof runAuditQuerySchema>;
export type BulkAuditBody = z.infer<typeof bulkAuditBodySchema>;
export type CachedAuditPayload = z.infer<typeof cachedAuditPayloadSchema>;

