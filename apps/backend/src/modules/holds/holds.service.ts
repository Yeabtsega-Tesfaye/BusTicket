import { HttpStatus, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { DomainException } from '../../common/exceptions/domain.exception';
import { IdempotencyService } from '../../common/services/idempotency.service';
import { PlatformPolicyService } from '../../common/services/platform-policy.service';
import { expireSeatHoldsByIds } from '../../common/utils/hold-cleanup.util';
import { DatabaseService } from '../../database/database.service';
import { AuditLogService } from '../audit/audit-log.service';
import {
  toSeatHoldResponseDto,
  type CreateSeatHoldDto,
  type SeatHoldResponseDto,
} from './dto/holds.dto';

/**
 * Atomically reserves 1–5 seats on a published trip using sorted `SELECT ... FOR UPDATE` locks
 * (`BR-026`..`BR-032`, `NFR-027`), handles idempotent retries (`NFR-012`), and allows manual hold release (`FR-048`).
 */
@Injectable()
export class HoldsService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly platformPolicyService: PlatformPolicyService,
    private readonly idempotencyService: IdempotencyService,
    private readonly auditLogService: AuditLogService,
  ) {}

  async createSeatHold(
    passengerId: string,
    tripId: string,
    dto: CreateSeatHoldDto,
    idempotencyKeyHeader?: string | string[],
    ipAddress?: string | null,
  ): Promise<SeatHoldResponseDto> {
    const cleanedLabels = dto.seatLabels.map((label) => label.trim());
    if (
      cleanedLabels.some((label) => label.length === 0) ||
      new Set(cleanedLabels).size !== cleanedLabels.length
    ) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'seatLabels must contain unique, non-empty seat identifiers.',
      );
    }

    const sortedLabels = [...cleanedLabels].sort();

    return this.idempotencyService.runIdempotent(
      {
        actorId: passengerId,
        idempotencyKeyHeader,
        method: 'POST',
        path: `/api/v1/trips/${tripId}/holds`,
        payload: { tripId, seatLabels: dto.seatLabels },
        successStatus: HttpStatus.CREATED,
      },
      async (trx) => {
        // Lock the trip metadata rows FOR SHARE so independent seat buyers proceed in parallel
        // while blocking concurrent trip cancellation or bus swaps (`FOR UPDATE`).
        const trip = await trx
          .selectFrom('trips as t')
          .innerJoin('operators as op', 'op.id', 't.operator_id')
          .innerJoin('direct_routes as dr', 'dr.id', 't.route_id')
          .innerJoin('buses as b', 'b.id', 't.bus_id')
          .select([
            't.id',
            't.operator_id',
            't.status',
            't.departure_time_utc',
            'op.status as operator_status',
            'dr.is_active as route_is_active',
            'b.status as bus_status',
          ])
          .where('t.id', '=', tripId)
          .forShare()
          .executeTakeFirst();

        if (!trip) {
          throw new DomainException(
            HttpStatus.NOT_FOUND,
            'TRIP_NOT_FOUND',
            'Trip not found.',
          );
        }

        const policy = await this.platformPolicyService.getPolicy(trx);
        const now = new Date();
        const cutoffMs = policy.bookingCutoffMinutes * 60_000;
        const isBookable =
          trip.status === 'PUBLISHED' &&
          trip.operator_status === 'APPROVED' &&
          trip.route_is_active &&
          trip.bus_status === 'ACTIVE' &&
          trip.departure_time_utc.getTime() > now.getTime() + cutoffMs;

        if (!isBookable) {
          throw new DomainException(
            HttpStatus.GONE,
            'TRIP_NOT_BOOKABLE',
            'This trip is not open for booking or has passed the pre-departure booking cutoff.',
          );
        }

        if (
          sortedLabels.length < 1 ||
          sortedLabels.length > policy.maxPassengersPerBooking
        ) {
          throw new DomainException(
            HttpStatus.BAD_REQUEST,
            'VALIDATION_ERROR',
            `A seat hold may include between 1 and ${policy.maxPassengersPerBooking} seats.`,
          );
        }

        // Deterministic ascending lock order eliminates deadlocks when overlapping hold requests cross.
        const lockedSeats = await trx
          .selectFrom('trip_seat_inventory')
          .select([
            'id',
            'seat_label',
            'status',
            'seat_hold_id',
            'hold_expires_at_utc',
          ])
          .where('trip_id', '=', tripId)
          .where('seat_label', 'in', sortedLabels)
          .orderBy('seat_label', 'asc')
          .forUpdate()
          .execute();

        const foundLabels = new Set(lockedSeats.map((s) => s.seat_label));
        const missingLabels = sortedLabels.filter((lbl) => !foundLabels.has(lbl));
        if (missingLabels.length > 0) {
          throw new DomainException(
            HttpStatus.BAD_REQUEST,
            'INVALID_SEAT_SELECTION',
            `Requested seat(s) do not exist on this trip: ${missingLabels.join(', ')}.`,
            missingLabels.map((lbl) => ({
              field: 'seatLabels',
              reason: `Seat ${lbl} does not exist on this trip.`,
            })),
          );
        }

        const unavailableSeats: Array<{ seatLabel: string; status: string }> =
          [];
        const expiredHoldIdsToReclaim: string[] = [];

        for (const seat of lockedSeats) {
          if (seat.status === 'AVAILABLE') {
            continue;
          }
          if (
            seat.status === 'HELD' &&
            seat.hold_expires_at_utc !== null &&
            seat.hold_expires_at_utc.getTime() <= now.getTime()
          ) {
            if (seat.seat_hold_id) {
              expiredHoldIdsToReclaim.push(seat.seat_hold_id);
            }
            continue;
          }
          unavailableSeats.push({
            seatLabel: seat.seat_label,
            status: seat.status,
          });
        }

        if (unavailableSeats.length > 0) {
          throw new DomainException(
            HttpStatus.CONFLICT,
            'SEATS_UNAVAILABLE',
            'One or more selected seats are no longer available.',
            unavailableSeats.map((s) => ({
              field: 'seatLabels',
              reason: `Seat ${s.seatLabel} is currently ${s.status}.`,
            })),
          );
        }

        if (expiredHoldIdsToReclaim.length > 0) {
          await expireSeatHoldsByIds(trx, expiredHoldIdsToReclaim, now);
        }

        const expiresAt = new Date(
          now.getTime() + policy.seatHoldMinutes * 60_000,
        );

        const insertedHold = await trx
          .insertInto('seat_holds')
          .values({
            passenger_id: passengerId,
            trip_id: tripId,
            seat_count: sortedLabels.length,
            seat_labels: sortedLabels,
            status: 'ACTIVE',
            expires_at_utc: expiresAt,
            created_at_utc: now,
          })
          .returningAll()
          .executeTakeFirstOrThrow();

        await trx
          .updateTable('trip_seat_inventory')
          .set({
            status: 'HELD',
            seat_hold_id: insertedHold.id,
            hold_expires_at_utc: expiresAt,
            version: sql`version + 1`,
            updated_at_utc: now,
          })
          .where(
            'id',
            'in',
            lockedSeats.map((s) => s.id),
          )
          .execute();

        await this.auditLogService.record(
          {
            actorId: passengerId,
            actorRole: 'PASSENGER',
            operatorId: trip.operator_id,
            actionType: 'SEAT_HOLD_CREATED',
            targetEntityType: 'SeatHold',
            targetEntityId: insertedHold.id,
            ipAddress,
            metadata: {
              tripId,
              seatLabels: sortedLabels,
              expiresAtUtc: expiresAt.toISOString(),
            },
          },
          trx,
        );

        return toSeatHoldResponseDto(insertedHold, now);
      },
    );
  }

  /**
   * Returns current status and countdown for a hold owned exclusively by the caller.
   */
  async getSeatHold(
    passengerId: string,
    holdId: string,
  ): Promise<SeatHoldResponseDto> {
    const hold = await this.databaseService.db
      .selectFrom('seat_holds')
      .selectAll()
      .where('id', '=', holdId)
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
        'You do not have access to this seat hold.',
      );
    }

    return toSeatHoldResponseDto(hold, new Date());
  }

  /**
   * Manually releases an active unpaid seat hold back to AVAILABLE (`FR-048`, `SM-01`).
   */
  async releaseSeatHold(
    passengerId: string,
    holdId: string,
    ipAddress?: string | null,
  ): Promise<void> {
    const now = new Date();

    await this.databaseService.withTransaction(async (trx) => {
      const hold = await trx
        .selectFrom('seat_holds')
        .selectAll()
        .where('id', '=', holdId)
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
          'You do not have access to this seat hold.',
        );
      }

      if (hold.status === 'CONSUMED') {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'HOLD_ALREADY_CONSUMED',
          'Cannot release a hold that has already been confirmed by payment.',
        );
      }

      if (hold.status !== 'ACTIVE') {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'HOLD_NOT_ACTIVE',
          `Seat hold cannot be released because its status is ${hold.status}.`,
        );
      }

      await trx
        .updateTable('seat_holds')
        .set({
          status: 'RELEASED',
          released_at_utc: now,
        })
        .where('id', '=', hold.id)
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
        .where('seat_hold_id', '=', hold.id)
        .where('status', '=', 'HELD')
        .execute();

      const abandonedBookings = await trx
        .updateTable('bookings')
        .set({
          status: 'EXPIRED',
          updated_at_utc: now,
        })
        .where('seat_hold_id', '=', hold.id)
        .where('status', '=', 'PENDING_PAYMENT')
        .returning('id')
        .execute();

      if (abandonedBookings.length > 0) {
        await trx
          .updateTable('booking_passengers')
          .set({ is_active_allocation: false })
          .where(
            'booking_id',
            'in',
            abandonedBookings.map((b) => b.id),
          )
          .where('is_active_allocation', '=', true)
          .execute();
      }

      const trip = await trx
        .selectFrom('trips')
        .select('operator_id')
        .where('id', '=', hold.trip_id)
        .executeTakeFirst();

      await this.auditLogService.record(
        {
          actorId: passengerId,
          actorRole: 'PASSENGER',
          operatorId: trip?.operator_id ?? null,
          actionType: 'SEAT_HOLD_RELEASED',
          targetEntityType: 'SeatHold',
          targetEntityId: hold.id,
          ipAddress,
          metadata: {
            tripId: hold.trip_id,
            seatLabels: hold.seat_labels,
            abandonedBookingsCount: abandonedBookings.length,
          },
        },
        trx,
      );
    });
  }
}
