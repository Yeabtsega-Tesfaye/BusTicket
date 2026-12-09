import { DEFAULT_PLATFORM_POLICY } from '../../common/services/platform-policy.service';
import { evaluateRefundTier } from './utils/refund-tier.util';

describe('evaluateRefundTier (`BR-066`, `BR-067`, `OD-004`, `OD-005`)', () => {
  const now = new Date('2026-12-10T06:00:00.000Z');

  it('awards 100% refund when cancelled >= 48 hours before departure', () => {
    const departure = new Date(now.getTime() + 48 * 60 * 60 * 1000);
    const result = evaluateRefundTier(
      departure,
      now,
      DEFAULT_PLATFORM_POLICY,
      1500,
    );

    expect(result.allowed).toBe(true);
    expect(result.refundPercent).toBe(100);
    expect(result.refundAmountEtb).toBe(1500);
  });

  it('awards partial refund percent (default 80%) between 24 and 48 hours before departure', () => {
    const departure = new Date(now.getTime() + 36 * 60 * 60 * 1000);
    const result = evaluateRefundTier(
      departure,
      now,
      DEFAULT_PLATFORM_POLICY,
      1250,
    );

    expect(result.allowed).toBe(true);
    expect(result.refundPercent).toBe(80);
    expect(result.refundAmountEtb).toBe(1000);
  });

  it('respects dynamically configured partialRefundPercent from policy', () => {
    const departure = new Date(now.getTime() + 30 * 60 * 60 * 1000);
    const result = evaluateRefundTier(
      departure,
      now,
      { ...DEFAULT_PLATFORM_POLICY, partialRefundPercent: 75 },
      1000,
    );

    expect(result.allowed).toBe(true);
    expect(result.refundPercent).toBe(75);
    expect(result.refundAmountEtb).toBe(750);
  });

  it('rejects cancellation when fewer than 24 hours remain before departure', () => {
    const departure = new Date(now.getTime() + 23.9 * 60 * 60 * 1000);
    const result = evaluateRefundTier(
      departure,
      now,
      DEFAULT_PLATFORM_POLICY,
      1250,
    );

    expect(result.allowed).toBe(false);
    expect(result.refundAmountEtb).toBe(0);
  });
});
