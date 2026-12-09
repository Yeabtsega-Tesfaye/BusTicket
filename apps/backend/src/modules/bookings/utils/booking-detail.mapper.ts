import type { Kysely, Selectable, Transaction } from 'kysely';
import type {
  BookingsTable,
  Database,
  PaymentStatus,
} from '../../../database/database.types';
import { hydrateTripSummaries } from '../../trips/utils/trip-summary.mapper';
import type {
  BookingDetailDto,
  BookingTravelerDetailDto,
} from '../dto/bookings.dto';

/**
 * Hydrates `bookings` rows into full `BookingDetailDto` payloads using batched queries,
 * reusing `hydrateTripSummaries` and keeping booking status decoupled from payment status (`BR-039`).
 */
export async function hydrateBookingDetails(
  executor: Kysely<Database> | Transaction<Database>,
  bookings: ReadonlyArray<Selectable<BookingsTable>>,
): Promise<BookingDetailDto[]> {
  if (bookings.length === 0) {
    return [];
  }

  const bookingIds = bookings.map((b) => b.id);
  const tripIds = Array.from(new Set(bookings.map((b) => b.trip_id)));
  const holdIds = Array.from(
    new Set(
      bookings
        .map((b) => b.seat_hold_id)
        .filter((id): id is string => id !== null),
    ),
  );

  const [tripRows, passengers, tickets, payments, holds] = await Promise.all([
    executor
      .selectFrom('trips')
      .selectAll()
      .where('id', 'in', tripIds)
      .execute(),
    executor
      .selectFrom('booking_passengers')
      .selectAll()
      .where('booking_id', 'in', bookingIds)
      .orderBy('seat_label', 'asc')
      .execute(),
    executor
      .selectFrom('electronic_tickets')
      .select(['id', 'booking_passenger_id', 'status'])
      .where('booking_id', 'in', bookingIds)
      .execute(),
    executor
      .selectFrom('payment_transactions')
      .select(['booking_id', 'status', 'initiated_at_utc'])
      .where('booking_id', 'in', bookingIds)
      .orderBy('initiated_at_utc', 'desc')
      .execute(),
    holdIds.length > 0
      ? executor
          .selectFrom('seat_holds')
          .select(['id', 'expires_at_utc'])
          .where('id', 'in', holdIds)
          .execute()
      : Promise.resolve([]),
  ]);

  const tripSummaries = await hydrateTripSummaries(executor, tripRows);
  const tripMap = new Map(tripSummaries.map((t) => [t.id, t]));
  const holdExpiryMap = new Map(
    holds.map((h) => [h.id, h.expires_at_utc.toISOString()]),
  );
  const ticketByPassengerId = new Map(
    tickets.map((tk) => [tk.booking_passenger_id, tk]),
  );

  const latestPaymentByBooking = new Map<string, PaymentStatus>();
  for (const payment of payments) {
    if (!latestPaymentByBooking.has(payment.booking_id)) {
      latestPaymentByBooking.set(payment.booking_id, payment.status);
    }
  }

  const passengersByBooking = new Map<string, BookingTravelerDetailDto[]>();
  for (const p of passengers) {
    const ticket = ticketByPassengerId.get(p.id);
    const entry: BookingTravelerDetailDto = {
      seatLabel: p.seat_label,
      fullName: p.traveler_full_name,
      phone: p.traveler_phone,
      idReference: p.id_reference,
      ticketId: ticket?.id ?? null,
      ticketStatus: ticket?.status ?? null,
    };
    const existingList = passengersByBooking.get(p.booking_id);
    if (existingList) {
      existingList.push(entry);
    } else {
      passengersByBooking.set(p.booking_id, [entry]);
    }
  }

  return bookings.map((booking) => {
    const trip = tripMap.get(booking.trip_id);
    if (!trip) {
      throw new Error(`Missing trip summary for booking ${booking.id}`);
    }

    const holdExpiresAtUtc =
      booking.status === 'PENDING_PAYMENT' && booking.seat_hold_id
        ? (holdExpiryMap.get(booking.seat_hold_id) ?? null)
        : null;

    return {
      id: booking.id,
      bookingReference: booking.booking_reference,
      trip,
      bookingStatus: booking.status,
      latestPaymentStatus: latestPaymentByBooking.get(booking.id) ?? null,
      unitFareEtb: Number(booking.unit_fare_etb),
      seatCount: booking.seat_count,
      totalAmountEtb: Number(booking.total_amount_etb),
      currency: 'ETB',
      holdExpiresAtUtc,
      travelers: passengersByBooking.get(booking.id) ?? [],
      createdAtUtc: booking.created_at_utc.toISOString(),
    };
  });
}
