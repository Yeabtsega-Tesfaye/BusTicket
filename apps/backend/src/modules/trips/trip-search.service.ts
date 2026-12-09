import { HttpStatus, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import {
  buildPaginationMeta,
  type PaginationMeta,
} from '../../common/dto/pagination-query.dto';
import { DomainException } from '../../common/exceptions/domain.exception';
import { PlatformPolicyService } from '../../common/services/platform-policy.service';
import {
  currentEatDateString,
  eatDateRangeToUtc,
} from '../../common/utils/eat-time.util';
import { DatabaseService } from '../../database/database.service';
import type { SearchTripsQueryDto, TripSummaryDto } from './dto/trips.dto';
import { hydrateTripSummaries } from './utils/trip-summary.mapper';

/**
 * Public direct point-to-point trip search filtering out suspended operators,
 * non-PUBLISHED trips, past dates, and trips inside the booking cutoff (`BR-008`, `BR-013`, `OD-003`).
 */
@Injectable()
export class TripSearchService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly platformPolicyService: PlatformPolicyService,
  ) {}

  async searchTrips(
    query: SearchTripsQueryDto,
  ): Promise<{ data: TripSummaryDto[]; pagination: PaginationMeta }> {
    if (query.originLocationId === query.destinationLocationId) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'SAME_ORIGIN_DESTINATION',
        'Origin and destination locations must be distinct.',
      );
    }

    let range: { startUtc: Date; endUtc: Date };
    try {
      range = eatDateRangeToUtc(query.travelDate);
    } catch {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'travelDate must be a valid YYYY-MM-DD calendar date in EAT.',
      );
    }

    if (query.travelDate < currentEatDateString()) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'PAST_TRAVEL_DATE',
        'Travel date cannot be in the past.',
      );
    }

    const policy = await this.platformPolicyService.getPolicy();
    const minDepartureUtc = new Date(
      Date.now() + policy.bookingCutoffMinutes * 60_000,
    );
    const requiredPassengers = query.passengers ?? 1;
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    let countQuery = this.databaseService.db
      .selectFrom('trips')
      .innerJoin('operators as op', 'op.id', 'trips.operator_id')
      .innerJoin('direct_routes as dr', 'dr.id', 'trips.route_id')
      .innerJoin('buses as b', 'b.id', 'trips.bus_id')
      .select((eb) => eb.fn.count<string>('trips.id').as('total'))
      .where('trips.status', '=', 'PUBLISHED')
      .where('op.status', '=', 'APPROVED')
      .where('dr.is_active', '=', true)
      .where('dr.origin_location_id', '=', query.originLocationId)
      .where('dr.destination_location_id', '=', query.destinationLocationId)
      .where('b.status', '=', 'ACTIVE')
      .where('trips.departure_time_utc', '>=', range.startUtc)
      .where('trips.departure_time_utc', '<', range.endUtc)
      .where('trips.departure_time_utc', '>', minDepartureUtc)
      .where(
        sql<number>`(SELECT COUNT(*)::int FROM trip_seat_inventory tsi WHERE tsi.trip_id = trips.id AND (tsi.status = 'AVAILABLE' OR (tsi.status = 'HELD' AND tsi.hold_expires_at_utc <= NOW())))`,
        '>=',
        requiredPassengers,
      );

    let rowsQuery = this.databaseService.db
      .selectFrom('trips')
      .innerJoin('operators as op', 'op.id', 'trips.operator_id')
      .innerJoin('direct_routes as dr', 'dr.id', 'trips.route_id')
      .innerJoin('buses as b', 'b.id', 'trips.bus_id')
      .selectAll('trips')
      .where('trips.status', '=', 'PUBLISHED')
      .where('op.status', '=', 'APPROVED')
      .where('dr.is_active', '=', true)
      .where('dr.origin_location_id', '=', query.originLocationId)
      .where('dr.destination_location_id', '=', query.destinationLocationId)
      .where('b.status', '=', 'ACTIVE')
      .where('trips.departure_time_utc', '>=', range.startUtc)
      .where('trips.departure_time_utc', '<', range.endUtc)
      .where('trips.departure_time_utc', '>', minDepartureUtc)
      .where(
        sql<number>`(SELECT COUNT(*)::int FROM trip_seat_inventory tsi WHERE tsi.trip_id = trips.id AND (tsi.status = 'AVAILABLE' OR (tsi.status = 'HELD' AND tsi.hold_expires_at_utc <= NOW())))`,
        '>=',
        requiredPassengers,
      );

    if (query.busClass) {
      countQuery = countQuery.where('b.bus_class', '=', query.busClass);
      rowsQuery = rowsQuery.where('b.bus_class', '=', query.busClass);
    }

    if (query.sortBy === 'fare_asc') {
      rowsQuery = rowsQuery
        .orderBy('trips.base_fare_etb', 'asc')
        .orderBy('trips.departure_time_utc', 'asc');
    } else if (query.sortBy === 'fare_desc') {
      rowsQuery = rowsQuery
        .orderBy('trips.base_fare_etb', 'desc')
        .orderBy('trips.departure_time_utc', 'asc');
    } else {
      rowsQuery = rowsQuery.orderBy('trips.departure_time_utc', 'asc');
    }

    const [countRow, tripRows] = await Promise.all([
      countQuery.executeTakeFirstOrThrow(),
      rowsQuery.limit(limit).offset(offset).execute(),
    ]);

    const data = await hydrateTripSummaries(this.databaseService.db, tripRows);

    return {
      data,
      pagination: buildPaginationMeta(page, limit, Number(countRow.total)),
    };
  }
}
