import { randomBytes } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { Kysely, Transaction } from 'kysely';
import { DomainException } from '../../common/exceptions/domain.exception';
import {
  currentEatDateString,
  formatEatIso,
} from '../../common/utils/eat-time.util';
import { DatabaseService } from '../../database/database.service';
import type { Database } from '../../database/database.types';
import type { ElectronicTicketDto } from './dto/tickets.dto';
import { TicketCryptoService } from './ticket-crypto.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function generateCandidateTicketCode(now: Date): string {
  const datePart = currentEatDateString(now).replace(/-/g, '').slice(2);
  const rand = randomBytes(3).toString('hex').toUpperCase();
  return `TKT-${datePart}-${rand}`;
}

/**
 * Generates and retrieves individual Ed25519-signed electronic tickets (`FR-062`..`FR-067`, `BR-050`..`BR-052`).
 */
@Injectable()
export class TicketsService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly ticketCryptoService: TicketCryptoService,
  ) {}

  /**
   * Atomically issues 1 individual Ed25519-signed e-ticket per `booking_passengers` row inside the payment confirmation transaction.
   */
  async issueTicketsForBooking(
    trx: Transaction<Database>,
    context: {
      bookingId: string;
      bookingReference: string;
      tripId: string;
      operatorId: string;
      departureTimeUtc: Date;
      now?: Date;
    },
  ): Promise<ElectronicTicketDto[]> {
    const now = context.now ?? new Date();
    const passengers = await trx
      .selectFrom('booking_passengers')
      .select(['id', 'seat_label', 'traveler_full_name'])
      .where('booking_id', '=', context.bookingId)
      .where('is_active_allocation', '=', true)
      .orderBy('seat_label', 'asc')
      .execute();

    if (passengers.length === 0) {
      throw new Error(
        `Cannot issue tickets for booking ${context.bookingId}: no active traveler rows found.`,
      );
    }

    const departureIso = context.departureTimeUtc.toISOString();
    const issuedIso = now.toISOString();

    const rowsToInsert = [];
    for (const passenger of passengers) {
      const ticketCode = await this.allocateUniqueTicketCode(trx, now);
      const signed = this.ticketCryptoService.signClaims({
        v: 1,
        tid: ticketCode,
        bid: context.bookingId,
        trp: context.tripId,
        oid: context.operatorId,
        st: passenger.seat_label,
        dt: departureIso,
        iss: issuedIso,
      });

      rowsToInsert.push({
        ticket_code: ticketCode,
        booking_id: context.bookingId,
        booking_passenger_id: passenger.id,
        trip_id: context.tripId,
        operator_id: context.operatorId,
        seat_label: passenger.seat_label,
        traveler_name: passenger.traveler_full_name,
        qr_payload: signed.qrPayload,
        qr_signature: signed.qrSignature,
        status: 'ACTIVE' as const,
        issued_at_utc: now,
        updated_at_utc: now,
      });
    }

    await trx.insertInto('electronic_tickets').values(rowsToInsert).execute();

    return this.hydrateTicketsByWhere(trx, { bookingId: context.bookingId });
  }

  /**
   * Retrieves all individual e-tickets associated with an owned booking (`FR-064`).
   */
  async getBookingTickets(
    passengerId: string,
    bookingId: string,
  ): Promise<{ bookingId: string; tickets: ElectronicTicketDto[] }> {
    const booking = await this.databaseService.db
      .selectFrom('bookings')
      .select(['id', 'passenger_id'])
      .where('id', '=', bookingId)
      .executeTakeFirst();

    if (!booking) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'BOOKING_NOT_FOUND',
        'Booking not found.',
      );
    }

    if (booking.passenger_id !== passengerId) {
      throw new DomainException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'You do not have access to this booking.',
      );
    }

    const tickets = await this.hydrateTicketsByWhere(this.databaseService.db, {
      bookingId: booking.id,
    });

    return {
      bookingId: booking.id,
      tickets,
    };
  }

  /**
   * Retrieves a single e-ticket by unique human-readable `ticketId` (`TKT-...`) or UUID for the owning passenger (`FR-063`).
   */
  async getSingleTicket(
    passengerId: string,
    ticketIdOrCode: string,
  ): Promise<ElectronicTicketDto> {
    const cleanId = ticketIdOrCode.trim();
    const isUuid = UUID_REGEX.test(cleanId);

    const record = await this.databaseService.db
      .selectFrom('electronic_tickets as et')
      .innerJoin('bookings as b', 'b.id', 'et.booking_id')
      .select(['et.id', 'b.passenger_id'])
      .where((eb) =>
        isUuid
          ? eb.or([eb('et.ticket_code', '=', cleanId), eb('et.id', '=', cleanId)])
          : eb('et.ticket_code', '=', cleanId),
      )
      .executeTakeFirst();

    if (!record) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'TICKET_NOT_FOUND',
        'Electronic ticket not found.',
      );
    }

    if (record.passenger_id !== passengerId) {
      throw new DomainException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'You do not have access to this electronic ticket.',
      );
    }

    const [hydrated] = await this.hydrateTicketsByWhere(
      this.databaseService.db,
      { ticketRowId: record.id },
    );
    if (!hydrated) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'TICKET_NOT_FOUND',
        'Electronic ticket not found.',
      );
    }

    return hydrated;
  }

  private async allocateUniqueTicketCode(
    trx: Transaction<Database>,
    now: Date,
  ): Promise<string> {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const candidate = generateCandidateTicketCode(now);
      const existing = await trx
        .selectFrom('electronic_tickets')
        .select('id')
        .where('ticket_code', '=', candidate)
        .executeTakeFirst();
      if (!existing) {
        return candidate;
      }
    }
    throw new Error('Unable to allocate unique ticket_code.');
  }

  private async hydrateTicketsByWhere(
    executor: Kysely<Database> | Transaction<Database>,
    filter: { bookingId?: string; ticketRowId?: string },
  ): Promise<ElectronicTicketDto[]> {
    let query = executor
      .selectFrom('electronic_tickets as et')
      .innerJoin('bookings as b', 'b.id', 'et.booking_id')
      .innerJoin('trips as t', 't.id', 'et.trip_id')
      .innerJoin('operators as op', 'op.id', 'et.operator_id')
      .innerJoin('direct_routes as dr', 'dr.id', 't.route_id')
      .innerJoin('locations as orig', 'orig.id', 'dr.origin_location_id')
      .innerJoin('locations as dest', 'dest.id', 'dr.destination_location_id')
      .select([
        'et.id',
        'et.ticket_code',
        'b.booking_reference',
        'et.trip_id',
        'op.legal_name as operator_name',
        'orig.name_en as origin_en',
        'orig.name_am as origin_am',
        'dest.name_en as destination_en',
        'dest.name_am as destination_am',
        't.departure_time_utc',
        'et.traveler_name',
        'et.seat_label',
        'et.status',
        'et.qr_payload',
        'et.qr_signature',
        'et.issued_at_utc',
        'et.used_at_utc',
      ])
      .orderBy('et.seat_label', 'asc');

    if (filter.bookingId) {
      query = query.where('et.booking_id', '=', filter.bookingId);
    }
    if (filter.ticketRowId) {
      query = query.where('et.id', '=', filter.ticketRowId);
    }

    const rows = await query.execute();
    return rows.map((row) => ({
      id: row.id,
      ticketId: row.ticket_code,
      bookingReference: row.booking_reference,
      tripId: row.trip_id,
      operatorName: row.operator_name,
      originEn: row.origin_en,
      originAm: row.origin_am,
      destinationEn: row.destination_en,
      destinationAm: row.destination_am,
      departureTimeUtc: row.departure_time_utc.toISOString(),
      departureTimeEat: formatEatIso(row.departure_time_utc),
      travelerName: row.traveler_name,
      seatLabel: row.seat_label,
      status: row.status,
      signedQrPayload: `${row.qr_payload}.${row.qr_signature}`,
      issuedAtUtc: row.issued_at_utc.toISOString(),
      usedAtUtc: row.used_at_utc ? row.used_at_utc.toISOString() : null,
    }));
  }
}
