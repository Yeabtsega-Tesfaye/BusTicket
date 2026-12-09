import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import type { PlatformPolicyValues } from '../../../common/services/platform-policy.service';

export class UpdatePlatformPoliciesDto {
  @ApiPropertyOptional({ minimum: 1, maximum: 60, example: 10 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(60)
  seatHoldDurationMinutes?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 5, example: 5 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  maxPassengersPerBooking?: number;

  @ApiPropertyOptional({ minimum: 15, maximum: 360, example: 60 })
  @IsOptional()
  @IsInt()
  @Min(15)
  @Max(360)
  bookingCutoffMinutes?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 168, example: 24 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(168)
  cancellationDeadlineHours?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 336, example: 48 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(336)
  fullRefundHours?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 100, example: 80 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  partialRefundPercent?: number;
}

export interface PlatformPoliciesDto {
  seatHoldDurationMinutes: number;
  maxPassengersPerBooking: number;
  bookingCutoffMinutes: number;
  cancellationDeadlineHours: number;
  fullRefundHours: number;
  partialRefundPercent: number;
}

/**
 * Converts internal `PlatformPolicyValues` to OpenAPI `PlatformPolicies`.
 */
export function toPlatformPoliciesDto(
  policy: PlatformPolicyValues,
): PlatformPoliciesDto {
  return {
    seatHoldDurationMinutes: policy.seatHoldMinutes,
    maxPassengersPerBooking: policy.maxPassengersPerBooking,
    bookingCutoffMinutes: policy.bookingCutoffMinutes,
    cancellationDeadlineHours: policy.cancellationDeadlineHours,
    fullRefundHours: policy.fullRefundHours,
    partialRefundPercent: policy.partialRefundPercent,
  };
}
