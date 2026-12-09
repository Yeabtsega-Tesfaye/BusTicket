import { Injectable } from '@nestjs/common';
import type { Kysely, Transaction } from 'kysely';
import { DatabaseService } from '../../database/database.service';
import type { Database } from '../../database/database.types';

export interface PlatformPolicyValues {
  seatHoldMinutes: number;
  maxPassengersPerBooking: number;
  bookingCutoffMinutes: number;
  cancellationDeadlineHours: number;
  fullRefundHours: number;
  partialRefundPercent: number;
}

/**
 * Locked platform defaults from ODAR (`OD-001`..`OD-006`) and Business Rules (`BR-026`, `BR-027`).
 */
export const DEFAULT_PLATFORM_POLICY: Readonly<PlatformPolicyValues> = {
  seatHoldMinutes: 10,
  maxPassengersPerBooking: 5,
  bookingCutoffMinutes: 60,
  cancellationDeadlineHours: 24,
  fullRefundHours: 48,
  partialRefundPercent: 80,
};

/**
 * Reads runtime platform policy thresholds from `platform_policy_configs`, safely falling back to
 * the locked v1.0 defaults if no policy row has been persisted yet.
 */
@Injectable()
export class PlatformPolicyService {
  constructor(private readonly databaseService: DatabaseService) {}

  async getPolicy(
    executor: Kysely<Database> | Transaction<Database> = this.databaseService.db,
  ): Promise<PlatformPolicyValues> {
    const row = await executor
      .selectFrom('platform_policy_configs')
      .select([
        'seat_hold_minutes',
        'max_passengers_per_booking',
        'booking_cutoff_minutes',
        'cancellation_deadline_hours',
        'full_refund_hours',
        'partial_refund_percent',
      ])
      .orderBy('updated_at_utc', 'desc')
      .limit(1)
      .executeTakeFirst();

    if (!row) {
      return { ...DEFAULT_PLATFORM_POLICY };
    }

    return {
      seatHoldMinutes: row.seat_hold_minutes,
      maxPassengersPerBooking: row.max_passengers_per_booking,
      bookingCutoffMinutes: row.booking_cutoff_minutes,
      cancellationDeadlineHours: row.cancellation_deadline_hours,
      fullRefundHours: row.full_refund_hours,
      partialRefundPercent: row.partial_refund_percent,
    };
  }
}
