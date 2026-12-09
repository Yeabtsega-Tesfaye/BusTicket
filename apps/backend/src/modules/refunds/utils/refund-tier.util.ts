import type { PlatformPolicyValues } from '../../../common/services/platform-policy.service';

export interface RefundTierEvaluation {
  allowed: boolean;
  hoursUntilDeparture: number;
  refundPercent: number;
  refundAmountEtb: number;
}

/**
 * Evaluates self-service cancellation eligibility and tiered refund amount (`BR-066`, `BR-067`, `OD-004`, `OD-005`).
 */
export function evaluateRefundTier(
  departureTimeUtc: Date | string,
  now: Date,
  policy: PlatformPolicyValues,
  refundableBaseEtb: number,
): RefundTierEvaluation {
  const departureMs =
    departureTimeUtc instanceof Date
      ? departureTimeUtc.getTime()
      : new Date(departureTimeUtc).getTime();
  const hoursUntilDeparture = (departureMs - now.getTime()) / (60 * 60 * 1000);

  if (hoursUntilDeparture < policy.cancellationDeadlineHours) {
    return {
      allowed: false,
      hoursUntilDeparture,
      refundPercent: 0,
      refundAmountEtb: 0,
    };
  }

  const refundPercent =
    hoursUntilDeparture >= policy.fullRefundHours
      ? 100
      : policy.partialRefundPercent;

  const normalizedBase = Math.max(0, refundableBaseEtb);
  const refundAmountEtb =
    refundPercent > 0
      ? Number(((normalizedBase * refundPercent) / 100).toFixed(2))
      : 0;

  return {
    allowed: true,
    hoursUntilDeparture,
    refundPercent,
    refundAmountEtb,
  };
}
