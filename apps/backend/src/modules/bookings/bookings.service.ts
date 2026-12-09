import { HttpStatus, Injectable } from '@nestjs/common';
import type { Transaction } from 'kysely';
import {
  buildPaginationMeta,
  type PaginationMeta,
} from '../../common/dto/pagination-query.dto';
import { DomainException } from '../../common/exceptions/domain.exception';
import { IdempotencyService } from '../../common/services/idempotency.service';
import { PlatformPolicyService } from '../../common/services/platform-policy.service';
import { isPgUniqueViolation } from '../../common/utils/pg-errors.util';
import { DatabaseService } from '../../database/database.service';
import type { Database } from '../../database/database.types';
import { AuditLogService } from '../audit/audit-log.service';
import type {
  BookingDetailDto,
  CreateBookingDto,
  ListMyBookingsQueryDto,
} from './dto/bookings.dto';
import { hydrateBookingDetails } from './utils/booking-detail.mapper';
import {
  buildBookingReference,
  validateAndNormalizeTravelers,
} from './utils/booking-validation.util';

/**
 * Manages passenger multi-passenger bookings coupled 1-to-1 with held seats,
 * server-side fare computation (`BR-038`), and immutable booking history (`BR-040`).
 */
@Injectable()
export class BookingsService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly platformPolicyService: PlatformPolicyService,
    private readonly idempotencyService: IdempotencyService,
    private readonly auditLogService: AuditLogService,
  ) {}

  async createBooking(
    passengerId: string,
    dto: CreateBookingDto,
    idempotencyKeyHeader?: string | string[],
    ipAddress?: string | null,
  ): Promise<BookingDetailDto> {
    try {
      return await this.idempotencyService.runIdempotent(
        {
          actorId: passengerId,
          idempotencyKeyHeader,
          method: 'POST',
          path: '/api/v1/bookings',
          payload: dto,
          successStatus: HttpStatus.CREATED,
        },
        async (trx) => {
          const now = new Date();

          const hold = await trx
            .selectFrom('seat_holds')
            .selectAll()
            .where('id', '=', dto.holdId)
            .forUpdate()
            .executeTakeFirst();

          if (!hold) {
            throw new DomainException(
              HttpStatus.NOT_FOUND,
              'HOLD_NOT_FOUND',
              'Seat hold not found.',
            );
          }

          if (hold.passenger_id !== passengerId) {
            throw new DomainException(
              HttpStatus.FORBIDDEN,
              'FORBIDDEN',
              'You cannot create a booking using another passenger seat hold.',
            );
          }

          if (hold.status === 'CONSUMED') {
            throw new DomainException(
              HttpStatus.CONFLICT,
              'HOLD_ALREADY_CONSUMED',
              'This seat hold has already been confirmed by a completed booking.',
            );
          }

          if (
            hold.status !== 'ACTIVE' ||
            hold.expires_at_utc.getTime() <= now.getTime()
          ) {
            throw new DomainException(
              HttpStatus.GONE,
              'HOLD_EXPIRED',
              'The referenced seat hold has expired or was released.',
            );
          }

          const existingBookingForHold = await trx
            .selectFrom('bookings')
            .select('id')
            .where('seat_hold_id', '=', hold.id)
            .executeTakeFirst();

          if (existingBookingForHold) {
            throw new DomainException(
              HttpStatus.CONFLICT,
              'BOOKING_ALREADY_EXISTS_FOR_HOLD',
              'A booking already exists for this seat hold.',
            );
          }

          const trip = await trx
            .selectFrom('trips')
            .select([
              'id',
              'operator_id',
              'route_id',
              'bus_id',
              'departure_time_utc',
              'base_fare_etb',
              'status',
            ])
            .where('id', '=', hold.trip_id)
            .forShare()
            .executeTakeFirst();

          if (!trip) {
            throw new DomainException(
              HttpStatus.NOT_FOUND,
              'TRIP_NOT_FOUND',
              'Trip not found.',
            );
          }

          const [operator, route, bus, policy] = await Promise.all([
            trx
              .selectFrom('operators')
              .select('status')
              .where('id', '=', trip.operator_id)
              .executeTakeFirst(),
            trx
              .selectFrom('direct_routes')
              .select('is_active')
              .where('id', '=', trip.route_id)
              .executeTakeFirst(),
            trx
              .selectFrom('buses')
              .select('status')
              .where('id', '=', trip.bus_id)
              .executeTakeFirst(),
            this.platformPolicyService.getPolicy(trx),
          ]);

          const cutoffMs = policy.bookingCutoffMinutes * 60_000;
          const isTripBookable =
            trip.status === 'PUBLISHED' &&
            operator?.status === 'APPROVED' &&
            route?.is_active === true &&
            bus?.status === 'ACTIVE' &&
            trip.departure_time_utc.getTime() > now.getTime() + cutoffMs;

          if (!isTripBookable) {
            throw new DomainException(
              HttpStatus.GONE,
              'TRIP_NOT_BOOKABLE',
              'This trip is no longer open for booking or has passed its departure cutoff.',
            );
          }

          const heldSeats = await trx
            .selectFrom('trip_seat_inventory')
            .select(['id', 'seat_label', 'status', 'hold_expires_at_utc'])
            .where('trip_id', '=', hold.trip_id)
            .where('seat_hold_id', '=', hold.id)
            .where('status', '=', 'HELD')
            .orderBy('seat_label', 'asc')
            .forUpdate()
            .execute();

          if (
            heldSeats.length !== hold.seat_count ||
            heldSeats.length < 1 ||
            heldSeats.length > policy.maxPassengersPerBooking ||
            heldSeats.some(
              (s) =>
                s.hold_expires_at_utc === null ||
                s.hold_expires_at_utc.getTime() <= now.getTime(),
            )
          ) {
            throw new DomainException(
              HttpStatus.GONE,
              'HOLD_EXPIRED',
              'One or more held seats are no longer locked by this hold.',
            );
          }

          const normalizedTravelers = validateAndNormalizeTravelers(
            heldSeats.map((s) => s.seat_label),
            dto.travelers,
          );

          const seatByLabel = new Map(
            heldSeats.map((seat) => [seat.seat_label, seat]),
          );
          const bookingReference = await this.allocateUniqueBookingReference(
            trx,
            now,
          );

          const unitFareEtb = Number(trip.base_fare_etb);
          const seatCount = heldSeats.length;
          const totalAmountEtb = Number((unitFareEtb * seatCount).toFixed(2));

          const insertedBooking = await trx
            .insertInto('bookings')
            .values({
              booking_reference: bookingReference,
              passenger_id: passengerId,
              trip_id: trip.id,
              operator_id: trip.operator_id,
              seat_hold_id: hold.id,
              seat_count: seatCount,
              unit_fare_etb: unitFareEtb.toFixed(2),
              total_amount_etb: totalAmountEtb.toFixed(2),
              status: 'PENDING_PAYMENT',
            })
            .returningAll()
            .executeTakeFirstOrThrow();

          await trx
            .insertInto('booking_passengers')
            .values(
              normalizedTravelers.map((t) => ({
                booking_id: insertedBooking.id,
                trip_id: trip.id,
                operator_id: trip.operator_id,
                trip_seat_id: seatByLabel.get(t.seatLabel)!.id,
                seat_label: t.seatLabel,
                traveler_full_name: t.fullName,
                traveler_phone: t.phone,
                id_reference: t.idReference,
                is_active_allocation: true,
              })),
            )
            .execute();

          await this.auditLogService.record(
            {
              actorId: passengerId,
              actorRole: 'PASSENGER',
              operatorId: trip.operator_id,
              actionType: 'BOOKING_CREATED',
              targetEntityType: 'Booking',
              targetEntityId: insertedBooking.id,
              ipAddress,
              metadata: {
                bookingReference,
                tripId: trip.id,
                holdId: hold.id,
                seatCount,
                totalAmountEtb,
              },
            },
            trx,
          );

          const [detail] = await hydrateBookingDetails(trx, [insertedBooking]);
          return detail!;
        },
      );
    } catch (error) {
      if (isPgUniqueViolation(error, 'bookings_seat_hold_id_key')) {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'BOOKING_ALREADY_EXISTS_FOR_HOLD',
          'A booking already exists for this seat hold.',
        );
      }
      throw error;
    }
  }

  /**
   * Retrieves full multi-passenger booking details owned exclusively by the passenger (`FR-052`, `BR-034`).
   */
  async getBookingDetails(
    passengerId: string,
    bookingId: string,
  ): Promise<BookingDetailDto> {
    const booking = await this.databaseService.db
      .selectFrom('bookings')
      .selectAll()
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

    const [detail] = await hydrateBookingDetails(this.databaseService.db, [
      booking,
    ]);
    return detail!;
  }

  /**
   * Lists paginated historical and active bookings belonging to the authenticated passenger (`FR-008`, `BR-040`).
   */
  async listPassengerBookings(
    passengerId: string,
    query: ListMyBookingsQueryDto,
  ): Promise<{ data: BookingDetailDto[]; pagination: PaginationMeta }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    let countQuery = this.databaseService.db
      .selectFrom('bookings')
      .select((eb) => eb.fn.count<string>('id').as('total'))
      .where('passenger_id', '=', passengerId);

    let rowsQuery = this.databaseService.db
      .selectFrom('bookings')
      .selectAll()
      .where('passenger_id', '=', passengerId);

    if (query.status) {
      countQuery = countQuery.where('status', '=', query.status);
      rowsQuery = rowsQuery.where('status', '=', query.status);
    }

    const [countRow, rows] = await Promise.all([
      countQuery.executeTakeFirstOrThrow(),
      rowsQuery
        .orderBy('created_at_utc', 'desc')
        .limit(limit)
        .offset(offset)
        .execute(),
    ]);

    const data = await hydrateBookingDetails(this.databaseService.db, rows);

    return {
      data,
      pagination: buildPaginationMeta(page, limit, Number(countRow.total)),
    };
  }

  private async allocateUniqueBookingReference(
    trx: Transaction<Database>,
    now: Date,
  ): Promise<string> {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const candidate = buildBookingReference(now);
      const exists = await trx
        .selectFrom('bookings')
        .select('id')
        .where('booking_reference', '=', candidate)
        .executeTakeFirst();
      if (!exists) {
        return candidate;
      }
    }
    throw new Error('Unable to allocate unique booking reference.');
  }
}
