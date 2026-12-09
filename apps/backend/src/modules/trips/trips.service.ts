import { HttpStatus, Injectable } from '@nestjs/common';
import { sql, type Selectable, type Transaction } from 'kysely';
import {
  buildPaginationMeta,
  type PaginationMeta,
} from '../../common/dto/pagination-query.dto';
import { DomainException } from '../../common/exceptions/domain.exception';
import { PlatformPolicyService } from '../../common/services/platform-policy.service';
import {
  eatDateRangeToUtc,
  formatEatIso,
} from '../../common/utils/eat-time.util';
import { isPgExclusionViolation } from '../../common/utils/pg-errors.util';
import { DatabaseService } from '../../database/database.service';
import type {
  BusesTable,
  BusSeatTemplatesTable,
  Database,
} from '../../database/database.types';
import { AuditLogService } from '../audit/audit-log.service';
import { toLocationDto } from '../locations/dto/locations.dto';
import type {
  CancelTripDto,
  CreateTripDto,
  ListOperatorTripsQueryDto,
  TripManifestPassengerDto,
  TripManifestResponseDto,
  TripSummaryDto,
  UpdateTripDto,
} from './dto/trips.dto';
import { hydrateTripSummaries } from './utils/trip-summary.mapper';

/**
 * Manages operator trip scheduling, publishing, rescheduling/bus swaps, cancellations,
 * and passenger manifests (FR-030..FR-039, BR-005, BR-011..BR-012, BR-017..BR-025).
 */
@Injectable()
export class TripsService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly platformPolicyService: PlatformPolicyService,
    private readonly auditLogService: AuditLogService,
  ) {}

  /**
   * Creates a new trip (DRAFT or immediately PUBLISHED), atomically initializing seat inventory
   * and letting PostgreSQL GiST exclusion prevent bus schedule overlaps (`23P01`).
   */
  async createTrip(
    operatorId: string,
    managerId: string,
    dto: CreateTripDto,
    ipAddress?: string | null,
  ): Promise<TripSummaryDto> {
    const departureTime = new Date(dto.departureTimeUtc);
    const now = new Date();
    if (Number.isNaN(departureTime.getTime()) || departureTime <= now) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'INVALID_DEPARTURE_TIME',
        'Trip departure time must be a valid future ISO-8601 timestamp.',
      );
    }

    try {
      return await this.databaseService.withTransaction(async (trx) => {
        const [bus] = await this.lockTenantBusesOrdered(trx, operatorId, [
          dto.busId,
        ]);
        if (!bus) {
          throw new DomainException(
            HttpStatus.NOT_FOUND,
            'BUS_NOT_FOUND',
            'Bus not found.',
          );
        }
        if (bus.status !== 'ACTIVE') {
          throw new DomainException(
            HttpStatus.CONFLICT,
            'BUS_NOT_ACTIVE',
            'Inactive or maintenance buses cannot be scheduled for trips.',
          );
        }

        const seatTemplates = await this.loadValidatedSeatTemplates(trx, bus);

        const route = await trx
          .selectFrom('direct_routes')
          .select(['id', 'is_active', 'estimated_duration_min'])
          .where('id', '=', dto.routeId)
          .where('operator_id', '=', operatorId)
          .executeTakeFirst();

        if (!route) {
          throw new DomainException(
            HttpStatus.NOT_FOUND,
            'ROUTE_NOT_FOUND',
            'Direct route not found.',
          );
        }
        if (!route.is_active) {
          throw new DomainException(
            HttpStatus.CONFLICT,
            'ROUTE_INACTIVE',
            'Cannot schedule a trip on an inactive route.',
          );
        }

        const estimatedArrival = dto.estimatedArrivalTimeUtc
          ? new Date(dto.estimatedArrivalTimeUtc)
          : new Date(
              departureTime.getTime() + route.estimated_duration_min * 60_000,
            );
        if (
          Number.isNaN(estimatedArrival.getTime()) ||
          estimatedArrival <= departureTime
        ) {
          throw new DomainException(
            HttpStatus.BAD_REQUEST,
            'INVALID_DEPARTURE_TIME',
            'Estimated arrival time must be strictly after departure time.',
          );
        }

        const policy = await this.platformPolicyService.getPolicy(trx);
        const publishImmediately = dto.publishImmediately === true;
        if (publishImmediately) {
          this.assertOutsideBookingCutoff(
            departureTime,
            now,
            policy.bookingCutoffMinutes,
          );
        }

        const initialStatus = publishImmediately ? 'PUBLISHED' : 'DRAFT';

        const insertedTrip = await trx
          .insertInto('trips')
          .values({
            operator_id: operatorId,
            route_id: route.id,
            bus_id: bus.id,
            departure_time_utc: departureTime,
            estimated_arrival_time_utc: estimatedArrival,
            base_fare_etb: dto.baseFareEtb.toFixed(2),
            status: initialStatus,
          })
          .returningAll()
          .executeTakeFirstOrThrow();

        await trx
          .insertInto('trip_seat_inventory')
          .values(
            seatTemplates.map((template) => ({
              trip_id: insertedTrip.id,
              seat_template_id: template.id,
              seat_label: template.seat_label!,
              status: 'AVAILABLE',
            })),
          )
          .execute();

        await this.auditLogService.record(
          {
            actorId: managerId,
            actorRole: 'OPERATOR_MANAGER',
            operatorId,
            actionType: publishImmediately
              ? 'TRIP_CREATED_AND_PUBLISHED'
              : 'TRIP_CREATED',
            targetEntityType: 'Trip',
            targetEntityId: insertedTrip.id,
            ipAddress,
            metadata: {
              routeId: route.id,
              busId: bus.id,
              status: initialStatus,
              departureTimeUtc: departureTime.toISOString(),
              baseFareEtb: dto.baseFareEtb,
            },
          },
          trx,
        );

        const [summary] = await hydrateTripSummaries(trx, [insertedTrip]);
        return summary!;
      });
    } catch (error) {
      if (isPgExclusionViolation(error, 'excl_bus_no_overlapping_trips')) {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'BUS_SCHEDULE_OVERLAP',
          'Selected bus already has an overlapping scheduled trip in this time window.',
        );
      }
      throw error;
    }
  }

  /**
   * Lists trips belonging exclusively to the authenticated operator with optional status & EAT date filters.
   */
  async listOperatorTrips(
    operatorId: string,
    query: ListOperatorTripsQueryDto,
  ): Promise<{ data: TripSummaryDto[]; pagination: PaginationMeta }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    let countQuery = this.databaseService.db
      .selectFrom('trips')
      .select((eb) => eb.fn.count<string>('id').as('total'))
      .where('operator_id', '=', operatorId);

    let rowsQuery = this.databaseService.db
      .selectFrom('trips')
      .selectAll()
      .where('operator_id', '=', operatorId);

    if (query.status) {
      countQuery = countQuery.where('status', '=', query.status);
      rowsQuery = rowsQuery.where('status', '=', query.status);
    }

    if (query.fromDate) {
      const { startUtc } = this.parseEatDateOrThrow(query.fromDate, 'fromDate');
      countQuery = countQuery.where('departure_time_utc', '>=', startUtc);
      rowsQuery = rowsQuery.where('departure_time_utc', '>=', startUtc);
    }

    if (query.toDate) {
      const { endUtc } = this.parseEatDateOrThrow(query.toDate, 'toDate');
      countQuery = countQuery.where('departure_time_utc', '<', endUtc);
      rowsQuery = rowsQuery.where('departure_time_utc', '<', endUtc);
    }

    const [countRow, trips] = await Promise.all([
      countQuery.executeTakeFirstOrThrow(),
      rowsQuery
        .orderBy('departure_time_utc', 'asc')
        .limit(limit)
        .offset(offset)
        .execute(),
    ]);

    const summaries = await hydrateTripSummaries(this.databaseService.db, trips);

    return {
      data: summaries,
      pagination: buildPaginationMeta(page, limit, Number(countRow.total)),
    };
  }

  /**
   * Transitions a DRAFT trip to PUBLISHED after verifying active bus/route and booking cutoff (`OD-003`).
   */
  async publishTrip(
    operatorId: string,
    managerId: string,
    tripId: string,
    ipAddress?: string | null,
  ): Promise<TripSummaryDto> {
    return this.databaseService.withTransaction(async (trx) => {
      const trip = await trx
        .selectFrom('trips')
        .selectAll()
        .where('id', '=', tripId)
        .where('operator_id', '=', operatorId)
        .forUpdate()
        .executeTakeFirst();

      if (!trip) {
        throw new DomainException(
          HttpStatus.NOT_FOUND,
          'TRIP_NOT_FOUND',
          'Trip not found.',
        );
      }

      if (trip.status !== 'DRAFT') {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'TRIP_ALREADY_FINALIZED',
          `Only DRAFT trips can be published (current status: ${trip.status}).`,
        );
      }

      const [bus] = await this.lockTenantBusesOrdered(trx, operatorId, [
        trip.bus_id,
      ]);
      if (!bus || bus.status !== 'ACTIVE') {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'BUS_NOT_ACTIVE',
          'Assigned bus must remain ACTIVE to publish this trip.',
        );
      }

      const route = await trx
        .selectFrom('direct_routes')
        .select(['id', 'is_active'])
        .where('id', '=', trip.route_id)
        .where('operator_id', '=', operatorId)
        .executeTakeFirst();

      if (!route || !route.is_active) {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'ROUTE_INACTIVE',
          'Assigned route must remain ACTIVE to publish this trip.',
        );
      }

      const policy = await this.platformPolicyService.getPolicy(trx);
      this.assertOutsideBookingCutoff(
        trip.departure_time_utc,
        new Date(),
        policy.bookingCutoffMinutes,
      );

      // Refresh inventory from latest template only if draft has no referenced seats yet.
      const seatTemplates = await this.loadValidatedSeatTemplates(trx, bus);
      await this.syncDraftInventoryIfClean(trx, trip.id, seatTemplates);

      const updated = await trx
        .updateTable('trips')
        .set({
          status: 'PUBLISHED',
          updated_at_utc: new Date(),
        })
        .where('id', '=', trip.id)
        .returningAll()
        .executeTakeFirstOrThrow();

      await this.auditLogService.record(
        {
          actorId: managerId,
          actorRole: 'OPERATOR_MANAGER',
          operatorId,
          actionType: 'TRIP_PUBLISHED',
          targetEntityType: 'Trip',
          targetEntityId: updated.id,
          ipAddress,
        },
        trx,
      );

      const [summary] = await hydrateTripSummaries(trx, [updated]);
      return summary!;
    });
  }

  /**
   * Reschedules a trip, swaps its bus (remapping seat inventory without dropping holds/bookings),
   * or updates fare while queuing localized change notifications (`BR-012`, `BR-024`, `BR-069`).
   */
  async updateTrip(
    operatorId: string,
    managerId: string,
    tripId: string,
    dto: UpdateTripDto,
    ipAddress?: string | null,
  ): Promise<TripSummaryDto> {
    if (
      dto.busId === undefined &&
      dto.departureTimeUtc === undefined &&
      dto.estimatedArrivalTimeUtc === undefined &&
      dto.baseFareEtb === undefined
    ) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'At least one trip field must be provided for update.',
      );
    }

    try {
      return await this.databaseService.withTransaction(async (trx) => {
        const trip = await trx
          .selectFrom('trips')
          .selectAll()
          .where('id', '=', tripId)
          .where('operator_id', '=', operatorId)
          .forUpdate()
          .executeTakeFirst();

        if (!trip) {
          throw new DomainException(
            HttpStatus.NOT_FOUND,
            'TRIP_NOT_FOUND',
            'Trip not found.',
          );
        }

        if (
          trip.status === 'CANCELLED' ||
          trip.status === 'COMPLETED' ||
          trip.status === 'DEPARTED'
        ) {
          throw new DomainException(
            HttpStatus.CONFLICT,
            'TRIP_NOT_EDITABLE',
            `Trips with status ${trip.status} cannot be modified.`,
          );
        }

        const now = new Date();
        const targetBusId = dto.busId ?? trip.bus_id;
        const lockedBuses = await this.lockTenantBusesOrdered(trx, operatorId, [
          trip.bus_id,
          targetBusId,
        ]);
        const targetBus = lockedBuses.find((b) => b.id === targetBusId);

        if (!targetBus) {
          throw new DomainException(
            HttpStatus.NOT_FOUND,
            'BUS_NOT_FOUND',
            'Replacement bus not found.',
          );
        }
        if (targetBus.status !== 'ACTIVE') {
          throw new DomainException(
            HttpStatus.CONFLICT,
            'BUS_NOT_ACTIVE',
            'Selected bus must be ACTIVE.',
          );
        }

        const nextDeparture =
          dto.departureTimeUtc !== undefined
            ? new Date(dto.departureTimeUtc)
            : trip.departure_time_utc;

        if (Number.isNaN(nextDeparture.getTime()) || nextDeparture <= now) {
          throw new DomainException(
            HttpStatus.BAD_REQUEST,
            'INVALID_DEPARTURE_TIME',
            'Trip departure time must be a valid future ISO-8601 timestamp.',
          );
        }

        const currentDurationMs =
          trip.estimated_arrival_time_utc.getTime() -
          trip.departure_time_utc.getTime();
        const nextArrival =
          dto.estimatedArrivalTimeUtc !== undefined
            ? new Date(dto.estimatedArrivalTimeUtc)
            : dto.departureTimeUtc !== undefined
              ? new Date(nextDeparture.getTime() + currentDurationMs)
              : trip.estimated_arrival_time_utc;

        if (
          Number.isNaN(nextArrival.getTime()) ||
          nextArrival <= nextDeparture
        ) {
          throw new DomainException(
            HttpStatus.BAD_REQUEST,
            'INVALID_DEPARTURE_TIME',
            'Estimated arrival time must be strictly after departure time.',
          );
        }

        if (trip.status === 'PUBLISHED') {
          const policy = await this.platformPolicyService.getPolicy(trx);
          this.assertOutsideBookingCutoff(
            nextDeparture,
            now,
            policy.bookingCutoffMinutes,
          );
        }

        if (targetBusId !== trip.bus_id) {
          await this.remapSeatInventoryForBusSwap(trx, trip.id, targetBus);
        }

        const nextBaseFare =
          dto.baseFareEtb !== undefined
            ? dto.baseFareEtb.toFixed(2)
            : trip.base_fare_etb;

        const scheduleOrBusChanged =
          targetBusId !== trip.bus_id ||
          nextDeparture.getTime() !== trip.departure_time_utc.getTime() ||
          nextArrival.getTime() !== trip.estimated_arrival_time_utc.getTime();

        const updated = await trx
          .updateTable('trips')
          .set({
            bus_id: targetBusId,
            departure_time_utc: nextDeparture,
            estimated_arrival_time_utc: nextArrival,
            base_fare_etb: nextBaseFare,
            updated_at_utc: now,
          })
          .where('id', '=', trip.id)
          .returningAll()
          .executeTakeFirstOrThrow();

        if (scheduleOrBusChanged) {
          await this.queueNotificationsForTripPassengers(trx, {
            tripId: trip.id,
            eventType: 'TRIP_UPDATED',
            titleEn: 'Trip Schedule Updated',
            titleAm: 'የጉዞ መርሃ ግብር ተሻሽሏል',
            bodyEn: `Your bus trip schedule has been updated. New departure (EAT): ${formatEatIso(nextDeparture)}. Assigned bus plate: ${targetBus.plate_number}.`,
            bodyAm: `የጉዞዎ መርሃ ግብር ተሻሽሏል። አዲስ መነሻ ሰዓት (EAT): ${formatEatIso(nextDeparture)}፣ የአውቶቡስ ሰሌዳ ቁጥር: ${targetBus.plate_number}።`,
          });
        }

        await this.auditLogService.record(
          {
            actorId: managerId,
            actorRole: 'OPERATOR_MANAGER',
            operatorId,
            actionType: 'TRIP_UPDATED',
            targetEntityType: 'Trip',
            targetEntityId: trip.id,
            ipAddress,
            metadata: {
              previousBusId: trip.bus_id,
              newBusId: targetBusId,
              previousDepartureUtc: trip.departure_time_utc.toISOString(),
              newDepartureUtc: nextDeparture.toISOString(),
              baseFareEtb: Number(nextBaseFare),
            },
          },
          trx,
        );

        const [summary] = await hydrateTripSummaries(trx, [updated]);
        return summary!;
      });
    } catch (error) {
      if (isPgExclusionViolation(error, 'excl_bus_no_overlapping_trips')) {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'BUS_SCHEDULE_OVERLAP',
          'Updated schedule overlaps another trip on the selected bus.',
        );
      }
      throw error;
    }
  }

  /**
   * Atomically cancels a trip, releases holds, cancels active bookings & tickets, queues 100% refunds
   * obeying `trg_enforce_refund_ceiling`, queues passenger notifications, and appends an audit log (`BR-025`).
   */
  async cancelTrip(
    operatorId: string,
    managerId: string,
    tripId: string,
    dto: CancelTripDto,
    ipAddress?: string | null,
  ): Promise<TripSummaryDto> {
    const cleanReason = dto.reason.trim();
    const now = new Date();

    return this.databaseService.withTransaction(async (trx) => {
      const trip = await trx
        .selectFrom('trips')
        .selectAll()
        .where('id', '=', tripId)
        .where('operator_id', '=', operatorId)
        .forUpdate()
        .executeTakeFirst();

      if (!trip) {
        throw new DomainException(
          HttpStatus.NOT_FOUND,
          'TRIP_NOT_FOUND',
          'Trip not found.',
        );
      }

      if (
        trip.status === 'CANCELLED' ||
        trip.status === 'COMPLETED' ||
        trip.status === 'DEPARTED'
      ) {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'TRIP_NOT_CANCELLABLE',
          `Trip with status ${trip.status} cannot be cancelled.`,
        );
      }

      const cancelledTrip = await trx
        .updateTable('trips')
        .set({
          status: 'CANCELLED',
          cancellation_reason: cleanReason,
          updated_at_utc: now,
        })
        .where('id', '=', trip.id)
        .returningAll()
        .executeTakeFirstOrThrow();

      await trx
        .updateTable('seat_holds')
        .set({ status: 'RELEASED', released_at_utc: now })
        .where('trip_id', '=', trip.id)
        .where('status', '=', 'ACTIVE')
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
        .where('trip_id', '=', trip.id)
        .where('status', '!=', 'AVAILABLE')
        .execute();

      await trx
        .updateTable('electronic_tickets')
        .set({
          status: 'CANCELLED',
          updated_at_utc: now,
        })
        .where('trip_id', '=', trip.id)
        .where('status', '=', 'ACTIVE')
        .execute();

      const activeBookings = await trx
        .selectFrom('bookings')
        .selectAll()
        .where('trip_id', '=', trip.id)
        .where('status', 'in', ['PENDING_PAYMENT', 'CONFIRMED'])
        .forUpdate()
        .execute();

      let refundsQueued = 0;

      if (activeBookings.length > 0) {
        const bookingIds = activeBookings.map((b) => b.id);
        const confirmedBookings = activeBookings.filter(
          (b) => b.status === 'CONFIRMED',
        );
        const confirmedBookingIds = confirmedBookings.map((b) => b.id);

        await trx
          .updateTable('bookings')
          .set({
            status: 'CANCELLED',
            cancellation_reason: cleanReason,
            cancelled_at_utc: now,
            updated_at_utc: now,
          })
          .where('id', 'in', bookingIds)
          .execute();

        await trx
          .updateTable('booking_passengers')
          .set({ is_active_allocation: false })
          .where('booking_id', 'in', bookingIds)
          .where('is_active_allocation', '=', true)
          .execute();

        if (confirmedBookingIds.length > 0) {
          const settledPayments = await trx
            .selectFrom('payment_transactions')
            .select(['id', 'booking_id', 'operator_id', 'amount_etb'])
            .where('booking_id', 'in', confirmedBookingIds)
            .where('status', 'in', ['SUCCESSFUL', 'PARTIALLY_REFUNDED'])
            .execute();

          if (settledPayments.length > 0) {
            const paymentIds = settledPayments.map((p) => p.id);
            const existingRefunds = await trx
              .selectFrom('refund_transactions')
              .select(['payment_id', 'amount_etb'])
              .where('payment_id', 'in', paymentIds)
              .where('status', 'in', ['PENDING', 'COMPLETED'])
              .execute();

            const refundedByPayment = new Map<string, number>();
            for (const refund of existingRefunds) {
              const prev = refundedByPayment.get(refund.payment_id) ?? 0;
              refundedByPayment.set(
                refund.payment_id,
                prev + Number(refund.amount_etb),
              );
            }

            const refundRowsToInsert = settledPayments
              .map((payment) => {
                const paid = Number(payment.amount_etb);
                const alreadyRefunded = refundedByPayment.get(payment.id) ?? 0;
                const remaining = Number((paid - alreadyRefunded).toFixed(2));
                if (remaining <= 0) {
                  return null;
                }
                return {
                  payment_id: payment.id,
                  booking_id: payment.booking_id,
                  operator_id: payment.operator_id,
                  amount_etb: remaining.toFixed(2),
                  refund_percent: 100,
                  reason: cleanReason,
                  status: 'PENDING' as const,
                };
              })
              .filter((row): row is NonNullable<typeof row> => row !== null);

            if (refundRowsToInsert.length > 0) {
              await trx
                .insertInto('refund_transactions')
                .values(refundRowsToInsert)
                .execute();
              refundsQueued = refundRowsToInsert.length;
            }
          }

          const passengerIds = Array.from(
            new Set(confirmedBookings.map((b) => b.passenger_id)),
          );
          await this.queueNotificationsForPassengerBookings(trx, {
            bookings: confirmedBookings.map((b) => ({
              id: b.id,
              passenger_id: b.passenger_id,
            })),
            passengerIds,
            eventType: 'TRIP_CANCELLED',
            titleEn: 'Trip Cancelled — Full Refund Initiated',
            titleAm: 'ጉዞ ተሰርዟል — ሙሉ ተመላሽ ገንዘብ ተጀምሯል',
            bodyEn: `Your trip scheduled for ${formatEatIso(trip.departure_time_utc)} was cancelled by the operator (${cleanReason}). A 100% refund has been queued.`,
            bodyAm: `ለ${formatEatIso(trip.departure_time_utc)} ተይዞ የነበረው ጉዞዎ በአጓጓዡ ተሰርዟል (${cleanReason})። 100% ተመላሽ ገንዘብ በሂደት ላይ ነው።`,
          });
        }
      }

      await this.auditLogService.record(
        {
          actorId: managerId,
          actorRole: 'OPERATOR_MANAGER',
          operatorId,
          actionType: 'TRIP_CANCELLED',
          targetEntityType: 'Trip',
          targetEntityId: trip.id,
          ipAddress,
          metadata: {
            reason: cleanReason,
            cancelledBookingsCount: activeBookings.length,
            refundsQueuedCount: refundsQueued,
          },
        },
        trx,
      );

      const [summary] = await hydrateTripSummaries(trx, [cancelledTrip]);
      return summary!;
    });
  }

  /**
   * Returns the confirmed passenger manifest and boarding ticket counts for a tenant-owned trip (FR-038, BR-008).
   */
  async getTripManifest(
    operatorId: string,
    tripId: string,
  ): Promise<TripManifestResponseDto> {
    const trip = await this.databaseService.db
      .selectFrom('trips')
      .selectAll()
      .where('id', '=', tripId)
      .where('operator_id', '=', operatorId)
      .executeTakeFirst();

    if (!trip) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'TRIP_NOT_FOUND',
        'Trip not found.',
      );
    }

    const [route, bus, inventoryCountRow, rows] = await Promise.all([
      this.databaseService.db
        .selectFrom('direct_routes')
        .select(['origin_location_id', 'destination_location_id'])
        .where('id', '=', trip.route_id)
        .executeTakeFirstOrThrow(),
      this.databaseService.db
        .selectFrom('buses')
        .select(['id', 'plate_number', 'model', 'bus_class', 'total_capacity'])
        .where('id', '=', trip.bus_id)
        .executeTakeFirstOrThrow(),
      this.databaseService.db
        .selectFrom('trip_seat_inventory')
        .select((eb) => eb.fn.count<string>('id').as('total_seats'))
        .where('trip_id', '=', trip.id)
        .executeTakeFirstOrThrow(),
      this.databaseService.db
        .selectFrom('booking_passengers as bp')
        .innerJoin('bookings as b', 'b.id', 'bp.booking_id')
        .innerJoin('users as u', 'u.id', 'b.passenger_id')
        .leftJoin('electronic_tickets as et', 'et.booking_passenger_id', 'bp.id')
        .select([
          'b.id as booking_id',
          'b.booking_reference',
          'b.status as booking_status',
          'u.full_name as contact_name',
          'u.phone_number as contact_phone',
          'bp.traveler_full_name',
          'bp.traveler_phone',
          'bp.seat_label',
          'et.id as ticket_id',
          'et.ticket_code',
          'et.status as ticket_status',
        ])
        .where('bp.trip_id', '=', trip.id)
        .where('b.status', '=', 'CONFIRMED')
        .where('bp.is_active_allocation', '=', true)
        .orderBy('bp.seat_label', 'asc')
        .execute(),
    ]);

    const locations = await this.databaseService.db
      .selectFrom('locations')
      .selectAll()
      .where('id', 'in', [
        route.origin_location_id,
        route.destination_location_id,
      ])
      .execute();

    const originRow = locations.find((l) => l.id === route.origin_location_id);
    const destRow = locations.find(
      (l) => l.id === route.destination_location_id,
    );
    if (!originRow || !destRow) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'LOCATION_NOT_FOUND',
        'Route origin or destination location missing.',
      );
    }

    const passengers: TripManifestPassengerDto[] = rows.map((r) => ({
      bookingId: r.booking_id,
      bookingReference: r.booking_reference,
      bookingStatus: r.booking_status,
      contactName: r.contact_name,
      contactPhone: r.contact_phone,
      passengerName: r.traveler_full_name,
      passengerPhone: r.traveler_phone,
      seatLabel: r.seat_label,
      ticketId: r.ticket_id,
      ticketCode: r.ticket_code,
      ticketStatus: r.ticket_status,
    }));

    const usedTickets = passengers.filter(
      (p) => p.ticketStatus === 'USED',
    ).length;
    const pendingTickets = passengers.filter(
      (p) => p.ticketStatus === 'ACTIVE',
    ).length;
    const totalSeats = Number(inventoryCountRow.total_seats) || bus.total_capacity;

    return {
      tripId: trip.id,
      status: trip.status,
      departureTimeUtc: trip.departure_time_utc.toISOString(),
      departureTimeEat: formatEatIso(trip.departure_time_utc),
      route: {
        origin: toLocationDto(originRow),
        destination: toLocationDto(destRow),
      },
      bus: {
        id: bus.id,
        plateNumber: bus.plate_number,
        model: bus.model,
        busClass: bus.bus_class,
      },
      passengers,
      summary: {
        totalSeats,
        confirmedPassengers: passengers.length,
        usedTickets,
        pendingTickets,
      },
    };
  }

  private async lockTenantBusesOrdered(
    trx: Transaction<Database>,
    operatorId: string,
    busIds: string[],
  ): Promise<Array<Selectable<BusesTable>>> {
    const sortedIds = Array.from(new Set(busIds)).sort();
    return trx
      .selectFrom('buses')
      .selectAll()
      .where('operator_id', '=', operatorId)
      .where('id', 'in', sortedIds)
      .orderBy('id', 'asc')
      .forUpdate()
      .execute();
  }

  private async loadValidatedSeatTemplates(
    trx: Transaction<Database>,
    bus: Selectable<BusesTable>,
  ): Promise<Array<Selectable<BusSeatTemplatesTable>>> {
    if (bus.grid_rows === null || bus.grid_columns === null) {
      throw new DomainException(
        HttpStatus.CONFLICT,
        'SEAT_LAYOUT_NOT_FINALIZED',
        'Bus seating layout must be finalized before scheduling or publishing a trip.',
      );
    }

    const templates = await trx
      .selectFrom('bus_seat_templates')
      .selectAll()
      .where('bus_id', '=', bus.id)
      .where('cell_type', '=', 'SEAT')
      .orderBy('row_number', 'asc')
      .orderBy('col_number', 'asc')
      .execute();

    if (
      templates.length !== bus.total_capacity ||
      templates.some((t) => t.seat_label === null)
    ) {
      throw new DomainException(
        HttpStatus.CONFLICT,
        'SEAT_LAYOUT_NOT_FINALIZED',
        'Bus seating layout is incomplete or does not match bus capacity.',
      );
    }

    return templates;
  }

  private async syncDraftInventoryIfClean(
    trx: Transaction<Database>,
    tripId: string,
    seatTemplates: ReadonlyArray<Selectable<BusSeatTemplatesTable>>,
  ): Promise<void> {
    const referencedOrNonAvailable = await trx
      .selectFrom('trip_seat_inventory as tsi')
      .leftJoin('booking_passengers as bp', 'bp.trip_seat_id', 'tsi.id')
      .select(['tsi.id'])
      .where('tsi.trip_id', '=', tripId)
      .where((eb) =>
        eb.or([eb('tsi.status', '!=', 'AVAILABLE'), eb('bp.id', 'is not', null)]),
      )
      .limit(1)
      .executeTakeFirst();

    if (referencedOrNonAvailable) {
      return;
    }

    await trx
      .deleteFrom('trip_seat_inventory')
      .where('trip_id', '=', tripId)
      .execute();

    await trx
      .insertInto('trip_seat_inventory')
      .values(
        seatTemplates.map((template) => ({
          trip_id: tripId,
          seat_template_id: template.id,
          seat_label: template.seat_label!,
          status: 'AVAILABLE',
        })),
      )
      .execute();
  }

  private async remapSeatInventoryForBusSwap(
    trx: Transaction<Database>,
    tripId: string,
    replacementBus: Selectable<BusesTable>,
  ): Promise<void> {
    const newTemplates = await this.loadValidatedSeatTemplates(
      trx,
      replacementBus,
    );
    const now = new Date();

    // Opportunistically expire stale holds on the current trip before checking held seats.
    await trx
      .updateTable('seat_holds')
      .set({ status: 'EXPIRED' })
      .where('trip_id', '=', tripId)
      .where('status', '=', 'ACTIVE')
      .where('expires_at_utc', '<=', sql<Date>`NOW()`)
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
      .where('trip_id', '=', tripId)
      .where('status', '=', 'HELD')
      .where('hold_expires_at_utc', '<=', sql<Date>`NOW()`)
      .execute();

    const existingInventory = await trx
      .selectFrom('trip_seat_inventory')
      .selectAll()
      .where('trip_id', '=', tripId)
      .forUpdate()
      .execute();

    const newTemplateByLabel = new Map(
      newTemplates.map((t) => [t.seat_label!, t]),
    );
    const existingByLabel = new Map(
      existingInventory.map((inv) => [inv.seat_label, inv]),
    );

    const incompatibleActiveSeats = existingInventory
      .filter(
        (inv) =>
          (inv.status === 'BOOKED' || inv.status === 'HELD') &&
          !newTemplateByLabel.has(inv.seat_label),
      )
      .map((inv) => inv.seat_label);

    if (incompatibleActiveSeats.length > 0) {
      throw new DomainException(
        HttpStatus.CONFLICT,
        'INCOMPATIBLE_BUS_SEAT_MAP',
        `Replacement bus does not include held or booked seat(s): ${incompatibleActiveSeats.join(', ')}.`,
      );
    }

    const surplusAvailableIds: string[] = [];

    for (const inv of existingInventory) {
      const replacementTemplate = newTemplateByLabel.get(inv.seat_label);
      if (replacementTemplate) {
        await trx
          .updateTable('trip_seat_inventory')
          .set({
            seat_template_id: replacementTemplate.id,
            version: sql`version + 1`,
            updated_at_utc: now,
          })
          .where('id', '=', inv.id)
          .execute();
      } else {
        surplusAvailableIds.push(inv.id);
      }
    }

    if (surplusAvailableIds.length > 0) {
      const historicalRef = await trx
        .selectFrom('booking_passengers')
        .select('seat_label')
        .where('trip_seat_id', 'in', surplusAvailableIds)
        .limit(1)
        .executeTakeFirst();

      if (historicalRef) {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'INCOMPATIBLE_BUS_SEAT_MAP',
          `Replacement bus lacks seat ${historicalRef.seat_label} referenced by existing passenger records.`,
        );
      }

      await trx
        .deleteFrom('trip_seat_inventory')
        .where('id', 'in', surplusAvailableIds)
        .execute();
    }

    const seatsToInsert = newTemplates
      .filter((t) => !existingByLabel.has(t.seat_label!))
      .map((t) => ({
        trip_id: tripId,
        seat_template_id: t.id,
        seat_label: t.seat_label!,
        status: 'AVAILABLE' as const,
      }));

    if (seatsToInsert.length > 0) {
      await trx
        .insertInto('trip_seat_inventory')
        .values(seatsToInsert)
        .execute();
    }
  }

  private assertOutsideBookingCutoff(
    departureTime: Date,
    now: Date,
    bookingCutoffMinutes: number,
  ): void {
    const cutoffDeadlineMs = now.getTime() + bookingCutoffMinutes * 60_000;
    if (departureTime.getTime() <= cutoffDeadlineMs) {
      throw new DomainException(
        HttpStatus.CONFLICT,
        'TRIP_NOT_BOOKABLE',
        `Trip departure must be more than ${bookingCutoffMinutes} minutes in the future to be published or edited.`,
      );
    }
  }

  private parseEatDateOrThrow(
    dateStr: string,
    fieldName: string,
  ): { startUtc: Date; endUtc: Date } {
    try {
      return eatDateRangeToUtc(dateStr);
    } catch {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        `${fieldName} must be a valid YYYY-MM-DD calendar date.`,
      );
    }
  }

  private async queueNotificationsForTripPassengers(
    trx: Transaction<Database>,
    payload: {
      tripId: string;
      eventType: string;
      titleEn: string;
      titleAm: string;
      bodyEn: string;
      bodyAm: string;
    },
  ): Promise<void> {
    const confirmedBookings = await trx
      .selectFrom('bookings')
      .select(['id', 'passenger_id'])
      .where('trip_id', '=', payload.tripId)
      .where('status', '=', 'CONFIRMED')
      .execute();

    if (confirmedBookings.length === 0) {
      return;
    }

    const passengerIds = Array.from(
      new Set(confirmedBookings.map((b) => b.passenger_id)),
    );

    await this.queueNotificationsForPassengerBookings(trx, {
      bookings: confirmedBookings,
      passengerIds,
      eventType: payload.eventType,
      titleEn: payload.titleEn,
      titleAm: payload.titleAm,
      bodyEn: payload.bodyEn,
      bodyAm: payload.bodyAm,
    });
  }

  private async queueNotificationsForPassengerBookings(
    trx: Transaction<Database>,
    payload: {
      bookings: ReadonlyArray<{ id: string; passenger_id: string }>;
      passengerIds: string[];
      eventType: string;
      titleEn: string;
      titleAm: string;
      bodyEn: string;
      bodyAm: string;
    },
  ): Promise<void> {
    if (payload.bookings.length === 0 || payload.passengerIds.length === 0) {
      return;
    }

    const users = await trx
      .selectFrom('users')
      .select(['id', 'email', 'preferred_language'])
      .where('id', 'in', payload.passengerIds)
      .execute();

    const userMap = new Map(users.map((u) => [u.id, u]));

    const records = payload.bookings.map((booking) => {
      const user = userMap.get(booking.passenger_id);
      const lang = user?.preferred_language ?? 'en';
      return {
        user_id: booking.passenger_id,
        booking_id: booking.id,
        channel: user?.email ? ('EMAIL' as const) : ('FCM_PUSH' as const),
        language: lang,
        event_type: payload.eventType,
        title: lang === 'am' ? payload.titleAm : payload.titleEn,
        body: lang === 'am' ? payload.bodyAm : payload.bodyEn,
        delivery_status: 'QUEUED' as const,
      };
    });

    await trx.insertInto('notification_records').values(records).execute();
  }
}
