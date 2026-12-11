export interface OpportunityScoreInput {
  readonly performanceScore: number;
  readonly seoScore: number;
  readonly sslValid: boolean;
  readonly responseTimeMs: number;
}

export interface OpportunityScoreBreakdown {
  readonly score: number;
  readonly performanceDeficitPoints: number;
  readonly seoDeficitPoints: number;
  readonly sslPenaltyPoints: number;
  readonly latencyPenaltyPoints: number;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * Deterministic Lead Opportunity Score (0–100).
 *
 * Higher scores represent stronger B2B agency sales opportunities (prospects
 * with greater technical optimization needs):
 *   - Performance deficit : (100 - performanceScore) * 0.40  (0..40 pts)
 *   - SEO deficit         : (100 - seoScore)         * 0.35  (0..35 pts)
 *   - Invalid/missing SSL : sslValid ? 0 : 15                (0 or 15 pts)
 *   - Slow latency        : >1500ms => 10, >800ms => 5, else 0 (0, 5, or 10 pts)
 *
 * Total is rounded to an integer and strictly clamped to [0, 100].
 */
export function calculateOpportunityScore(
  input: OpportunityScoreInput,
): OpportunityScoreBreakdown {
  const perf = clamp(input.performanceScore, 0, 100);
  const seo = clamp(input.seoScore, 0, 100);
  const latency = Math.max(0, Number.isFinite(input.responseTimeMs) ? input.responseTimeMs : 0);

  const performanceDeficitPoints = Number(((100 - perf) * 0.4).toFixed(2));
  const seoDeficitPoints = Number(((100 - seo) * 0.35).toFixed(2));
  const sslPenaltyPoints = input.sslValid ? 0 : 15;
  const latencyPenaltyPoints = latency > 1500 ? 10 : latency > 800 ? 5 : 0;

  const rawTotal =
    performanceDeficitPoints +
    seoDeficitPoints +
    sslPenaltyPoints +
    latencyPenaltyPoints;

  return {
    score: clamp(Math.round(rawTotal), 0, 100),
    performanceDeficitPoints,
    seoDeficitPoints,
    sslPenaltyPoints,
    latencyPenaltyPoints,
  };
}

