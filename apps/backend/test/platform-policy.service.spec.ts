import type { Kysely } from 'kysely';
import {
  DEFAULT_PLATFORM_POLICY,
  PlatformPolicyService,
} from '../src/common/services/platform-policy.service';
import type { DatabaseService } from '../src/database/database.service';
import type { Database } from '../src/database/database.types';

function createMockExecutor(row: Record<string, number> | undefined): Kysely<Database> {
  const chain = {
    select: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    executeTakeFirst: jest.fn().mockResolvedValue(row),
  };

  return {
    selectFrom: jest.fn().mockReturnValue(chain),
  } as unknown as Kysely<Database>;
}

describe('PlatformPolicyService', () => {
  it('falls back safely to ODAR defaults when platform_policy_configs is empty', async () => {
    const db = createMockExecutor(undefined);
    const service = new PlatformPolicyService({ db } as DatabaseService);

    const policy = await service.getPolicy();
    expect(policy).toEqual(DEFAULT_PLATFORM_POLICY);
    expect(policy.bookingCutoffMinutes).toBe(60);
    expect(policy.seatHoldMinutes).toBe(10);
    expect(policy.maxPassengersPerBooking).toBe(5);
  });

  it('maps persisted platform_policy_configs columns when present', async () => {
    const db = createMockExecutor({
      seat_hold_minutes: 15,
      max_passengers_per_booking: 4,
      booking_cutoff_minutes: 90,
      cancellation_deadline_hours: 12,
      full_refund_hours: 36,
      partial_refund_percent: 75,
    });
    const service = new PlatformPolicyService({ db } as DatabaseService);

    const policy = await service.getPolicy();
    expect(policy).toEqual({
      seatHoldMinutes: 15,
      maxPassengersPerBooking: 4,
      bookingCutoffMinutes: 90,
      cancellationDeadlineHours: 12,
      fullRefundHours: 36,
      partialRefundPercent: 75,
    });
  });
});
