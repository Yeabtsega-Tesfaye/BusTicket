import { sql, type Kysely, type Selectable, type Transaction } from 'kysely';
import { formatEatIso } from '../../../common/utils/eat-time.util';
import type { Database, TripsTable } from '../../../database/database.types';
import {
  toLocationDto,
  type LocationDto,
} from '../../locations/dto/locations.dto';
import type { TripSummaryDto } from '../dto/trips.dto';

/**
 * Hydrates raw `trips` rows into public/operator `TripSummaryDto` payloads in a fixed number of
 * batched queries, computing real-time seat availability (treating expired holds as AVAILABLE).
 */
export async function hydrateTripSummaries(
  executor: Kysely<Database> | Transaction<Database>,
  trips: ReadonlyArray<Selectable<TripsTable>>,
): Promise<TripSummaryDto[]> {
  if (trips.length === 0) {
    return [];
  }

  const tripIds = trips.map((t) => t.id);
  const operatorIds = Array.from(new Set(trips.map((t) => t.operator_id)));
  const routeIds = Array.from(new Set(trips.map((t) => t.route_id)));
  const busIds = Array.from(new Set(trips.map((t) => t.bus_id)));

  const [operators, routes, buses, seatCounts] = await Promise.all([
    executor
      .selectFrom('operators')
      .select(['id', 'legal_name'])
      .where('id', 'in', operatorIds)
      .execute(),
    executor
      .selectFrom('direct_routes')
      .select(['id', 'origin_location_id', 'destination_location_id'])
      .where('id', 'in', routeIds)
      .execute(),
    executor
      .selectFrom('buses')
      .select(['id', 'plate_number', 'model', 'bus_class', 'total_capacity'])
      .where('id', 'in', busIds)
      .execute(),
    executor
      .selectFrom('trip_seat_inventory')
      .select([
        'trip_id',
        (eb) => eb.fn.count<string>('id').as('total_seats'),
        sql<string>`COUNT(*) FILTER (WHERE status = 'AVAILABLE' OR (status = 'HELD' AND hold_expires_at_utc <= NOW()))`.as(
          'available_seats',
        ),
      ])
      .where('trip_id', 'in', tripIds)
      .groupBy('trip_id')
      .execute(),
  ]);

  const locationIds = Array.from(
    new Set(
      routes.flatMap((r) => [r.origin_location_id, r.destination_location_id]),
    ),
  );

  const locations =
    locationIds.length > 0
      ? await executor
          .selectFrom('locations')
          .selectAll()
          .where('id', 'in', locationIds)
          .execute()
      : [];

  const operatorMap = new Map(operators.map((op) => [op.id, op]));
  const routeMap = new Map(routes.map((rt) => [rt.id, rt]));
  const busMap = new Map(buses.map((b) => [b.id, b]));
  const locationMap = new Map<string, LocationDto>(
    locations.map((loc) => [loc.id, toLocationDto(loc)]),
  );
  const seatCountMap = new Map(seatCounts.map((row) => [row.trip_id, row]));

  return trips.map((trip) => {
    const op = operatorMap.get(trip.operator_id);
    const route = routeMap.get(trip.route_id);
    const bus = busMap.get(trip.bus_id);
    if (!op || !route || !bus) {
      throw new Error(`Failed to hydrate relations for trip ${trip.id}`);
    }

    const origin = locationMap.get(route.origin_location_id);
    const destination = locationMap.get(route.destination_location_id);
    if (!origin || !destination) {
      throw new Error(`Failed to hydrate locations for trip ${trip.id}`);
    }

    const counts = seatCountMap.get(trip.id);
    const totalSeats = counts ? Number(counts.total_seats) : bus.total_capacity;
    const availableSeats = counts ? Number(counts.available_seats) : 0;

    return {
      id: trip.id,
      operator: {
        id: op.id,
        legalName: op.legal_name,
      },
      origin,
      destination,
      bus: {
        id: bus.id,
        plateNumber: bus.plate_number,
        model: bus.model,
        busClass: bus.bus_class,
        totalCapacity: bus.total_capacity,
      },
      departureTimeUtc: trip.departure_time_utc.toISOString(),
      departureTimeEat: formatEatIso(trip.departure_time_utc),
      estimatedArrivalTimeUtc: trip.estimated_arrival_time_utc.toISOString(),
      baseFareEtb: Number(trip.base_fare_etb),
      status: trip.status,
      totalSeats,
      availableSeats,
    };
  });
}
