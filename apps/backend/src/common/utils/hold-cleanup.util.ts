import { sql, type Transaction } from 'kysely';
import type { Database } from '../../database/database.types';

/**
 * Atomically expires overdue seat holds, releases locked seat inventory rows to `AVAILABLE`,
 * expires any linked `PENDING_PAYMENT` bookings, and deactivates `booking_passengers` allocations
 * so `uq_bp_active_trip_seat_allocation` never collides on subsequent seat holds (`BR-029`, `SM-01`).
 */
export async function expireSeatHoldsByIds(
  trx: Transaction<Database>,
  holdIds: ReadonlyArray<string>,
  now: Date = new Date(),
): Promise<number> {
  const uniqueHoldIds = Array.from(new Set(holdIds));
  if (uniqueHoldIds.length === 0) {
    return 0;
  }

  const expiredHolds = await trx
    .updateTable('seat_holds')
    .set({ status: 'EXPIRED' })
    .where('id', 'in', uniqueHoldIds)
    .where('status', '=', 'ACTIVE')
    .returning('id')
    .execute();

  await trx
    .updateTable('trip_seat_inventory')
    .set({
      status: 'AVAILABLE',
      seat_hold_id: null,
      hold_expires_at_utc: null,
      version: sql`version + 1`,
      updated_at_utc: now,
    })
    .where('seat_hold_id', 'in', uniqueHoldIds)
    .where('status', '=', 'HELD')
    .execute();

  const expiredBookings = await trx
    .updateTable('bookings')
    .set({
      status: 'EXPIRED',
      updated_at_utc: now,
    })
    .where('seat_hold_id', 'in', uniqueHoldIds)
    .where('status', '=', 'PENDING_PAYMENT')
    .returning('id')
    .execute();

  if (expiredBookings.length > 0) {
    await trx
      .updateTable('booking_passengers')
      .set({ is_active_allocation: false })
      .where(
        'booking_id',
        'in',
        expiredBookings.map((b) => b.id),
      )
      .where('is_active_allocation', '=', true)
      .execute();
  }

  return expiredHolds.length;
}
