import { sql, type Transaction } from 'kysely';
import type { Database } from '../../database/database.types';

/**
 * Checks whether a bus or direct route is referenced by future active trips with holds or bookings (BR-012, BR-016).
 */
export async function hasActiveBookedTrips(
  trx: Transaction<Database>,
  scope: { operatorId: string; busId?: string; routeId?: string },
): Promise<boolean> {
  let tripsQuery = trx
    .selectFrom('trips')
    .select('trips.id')
    .where('trips.operator_id', '=', scope.operatorId)
    .where('trips.status', 'in', ['PUBLISHED', 'DEPARTED'])
    .where('trips.estimated_arrival_time_utc', '>', new Date());

  if (scope.busId) {
    tripsQuery = tripsQuery.where('trips.bus_id', '=', scope.busId);
  }
  if (scope.routeId) {
    tripsQuery = tripsQuery.where('trips.route_id', '=', scope.routeId);
  }

  const futureTrips = await tripsQuery.execute();
  if (futureTrips.length === 0) {
    return false;
  }

  const tripIds = futureTrips.map((trip) => trip.id);

  const activeSeat = await trx
    .selectFrom('trip_seat_inventory')
    .select('id')
    .where('trip_id', 'in', tripIds)
    .where((eb) =>
      eb.or([
        eb('status', '=', 'BOOKED'),
        eb.and([
          eb('status', '=', 'HELD'),
          eb('hold_expires_at_utc', '>', sql<Date>`NOW()`),
        ]),
      ]),
    )
    .limit(1)
    .executeTakeFirst();

  if (activeSeat) {
    return true;
  }

  const activeBooking = await trx
    .selectFrom('bookings')
    .select('id')
    .where('trip_id', 'in', tripIds)
    .where('status', 'in', ['PENDING_PAYMENT', 'CONFIRMED'])
    .limit(1)
    .executeTakeFirst();

  return Boolean(activeBooking);
}
