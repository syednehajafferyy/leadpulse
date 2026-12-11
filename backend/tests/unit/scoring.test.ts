import { describe, expect, it } from 'vitest';
import { calculateOpportunityScore } from '../../src/utils/scoring';

describe('Deterministic lead opportunity scoring', () => {
  it('scores a perfect fast HTTPS site at 0 opportunity points', () => {
    const result = calculateOpportunityScore({
      performanceScore: 100,
      seoScore: 100,
      sslValid: true,
      responseTimeMs: 180,
    });

    expect(result).toEqual({
      score: 0,
      performanceDeficitPoints: 0,
      seoDeficitPoints: 0,
      sslPenaltyPoints: 0,
      latencyPenaltyPoints: 0,
    });
  });

  it('scores a worst-case slow non-SSL site at 100 opportunity points', () => {
    const result = calculateOpportunityScore({
      performanceScore: 0,
      seoScore: 0,
      sslValid: false,
      responseTimeMs: 2400,
    });

    expect(result).toEqual({
      score: 100,
      performanceDeficitPoints: 40,
      seoDeficitPoints: 35,
      sslPenaltyPoints: 15,
      latencyPenaltyPoints: 10,
    });
  });

  it('applies exact latency tier boundaries and produces deterministic identical outputs', () => {
    const at800 = calculateOpportunityScore({
      performanceScore: 40,
      seoScore: 60,
      sslValid: true,
      responseTimeMs: 800,
    });
    expect(at800.latencyPenaltyPoints).toBe(0);
    expect(at800.score).toBe(38); // 24 + 14 + 0 + 0

    const at801 = calculateOpportunityScore({
      performanceScore: 40,
      seoScore: 60,
      sslValid: true,
      responseTimeMs: 801,
    });
    expect(at801.latencyPenaltyPoints).toBe(5);
    expect(at801.score).toBe(43);

    const at1501 = calculateOpportunityScore({
      performanceScore: 40,
      seoScore: 60,
      sslValid: true,
      responseTimeMs: 1501,
    });
    expect(at1501.latencyPenaltyPoints).toBe(10);
    expect(at1501.score).toBe(48);

    // Determinism check
    expect(
      calculateOpportunityScore({
        performanceScore: 40,
        seoScore: 60,
        sslValid: true,
        responseTimeMs: 1501,
      }),
    ).toEqual(at1501);
  });

  it('clamps out-of-range inputs safely within [0, 100]', () => {
    expect(
      calculateOpportunityScore({
        performanceScore: -50,
        seoScore: -10,
        sslValid: false,
        responseTimeMs: 5000,
      }).score,
    ).toBe(100);

    expect(
      calculateOpportunityScore({
        performanceScore: 140,
        seoScore: 120,
        sslValid: true,
        responseTimeMs: -100,
      }).score,
    ).toBe(0);
  });
});

