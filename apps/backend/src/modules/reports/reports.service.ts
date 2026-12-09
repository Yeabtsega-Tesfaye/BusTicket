import { HttpStatus, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { DomainException } from '../../common/exceptions/domain.exception';
import { eatDateRangeToUtc } from '../../common/utils/eat-time.util';
import { DatabaseService } from '../../database/database.service';
import { TripsService } from '../trips/trips.service';
import type {
  AdminPlatformReportQueryDto,
  ExportReportQueryDto,
  FinancialReportSummaryDto,
  OperatorReportSummaryQueryDto,
} from './dto/reports.dto';
import { buildCsvBuffer } from './utils/csv-export.util';
import { buildPdfDocumentBuffer } from './utils/pdf-export.util';

interface SummaryScope {
  operatorId?: string;
  routeId?: string;
  tripId?: string;
  fromDate: string;
  toDate: string;
}

export interface ExportedReportFile {
  buffer: Buffer;
  contentType: string;
  filename: string;
}

/**
 * Computes transaction-backed financial & occupancy reports (`BR-071`) with strict
 * tenant isolation (`BR-005`, `BR-072`) and generates formula-safe CSV / valid PDF exports (`FR-092`).
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly tripsService: TripsService,
  ) {}

  /**
   * Returns tenant-scoped financial and operational summary for an operator manager.
   */
  async getOperatorSummary(
    operatorId: string,
    query: OperatorReportSummaryQueryDto,
  ): Promise<FinancialReportSummaryDto> {
    return this.computeFinancialSummary({
      operatorId,
      routeId: query.routeId,
      tripId: query.tripId,
      fromDate: query.fromDate,
      toDate: query.toDate,
    });
  }

  /**
   * Returns platform-wide aggregated financial metrics across all operators (or a single filtered operator).
   */
  async getPlatformReport(
    query: AdminPlatformReportQueryDto,
  ): Promise<FinancialReportSummaryDto> {
    return this.computeFinancialSummary({
      operatorId: query.operatorId,
      fromDate: query.fromDate,
      toDate: query.toDate,
    });
  }

  /**
   * Generates downloadable CSV or PDF files for operator revenue summaries or trip manifests.
   */
  async exportOperatorReport(
    operatorId: string,
    query: ExportReportQueryDto,
  ): Promise<ExportedReportFile> {
    if (query.reportType === 'REVENUE_SUMMARY') {
      if (!query.fromDate || !query.toDate) {
        throw new DomainException(
          HttpStatus.BAD_REQUEST,
          'VALIDATION_ERROR',
          'fromDate and toDate are required for REVENUE_SUMMARY exports.',
        );
      }

      const summary = await this.computeFinancialSummary({
        operatorId,
        fromDate: query.fromDate,
        toDate: query.toDate,
        tripId: query.tripId,
      });

      const filename = `revenue-summary-${summary.fromDate}-to-${summary.toDate}.${query.format}`;
      if (query.format === 'csv') {
        const buffer = buildCsvBuffer(
          [
            'fromDate',
            'toDate',
            'totalBookings',
            'confirmedBookings',
            'cancelledBookings',
            'averageOccupancyPercent',
            'grossRevenueEtb',
            'completedRefundsEtb',
            'netRevenueEtb',
          ],
          [
            [
              summary.fromDate,
              summary.toDate,
              summary.totalBookings,
              summary.confirmedBookings,
              summary.cancelledBookings,
              summary.averageOccupancyPercent,
              summary.grossRevenueEtb.toFixed(2),
              summary.completedRefundsEtb.toFixed(2),
              summary.netRevenueEtb.toFixed(2),
            ],
          ],
        );
        return {
          buffer,
          contentType: 'text/csv; charset=utf-8',
          filename,
        };
      }

      const pdfBuffer = buildPdfDocumentBuffer(
        `BusTicket Ethiopia - Operator Revenue Summary (${summary.fromDate} to ${summary.toDate})`,
        [
          `Total Bookings: ${summary.totalBookings}`,
          `Confirmed Bookings: ${summary.confirmedBookings}`,
          `Cancelled Bookings: ${summary.cancelledBookings}`,
          `Average Occupancy: ${summary.averageOccupancyPercent.toFixed(2)}%`,
          `Gross Revenue (ETB): ${summary.grossRevenueEtb.toFixed(2)}`,
          `Completed Refunds (ETB): ${summary.completedRefundsEtb.toFixed(2)}`,
          `Net Revenue (ETB): ${summary.netRevenueEtb.toFixed(2)}`,
        ],
      );
      return {
        buffer: pdfBuffer,
        contentType: 'application/pdf',
        filename,
      };
    }

    if (!query.tripId) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'tripId is required for TRIP_MANIFEST exports.',
      );
    }

    const manifest = await this.tripsService.getTripManifest(
      operatorId,
      query.tripId,
    );
    const filename = `trip-manifest-${manifest.tripId}.${query.format}`;

    if (query.format === 'csv') {
      const buffer = buildCsvBuffer(
        [
          'bookingReference',
          'bookingStatus',
          'seatLabel',
          'travelerName',
          'travelerPhone',
          'ticketCode',
          'ticketStatus',
        ],
        manifest.passengers.map((passenger) => [
          passenger.bookingReference,
          passenger.bookingStatus,
          passenger.seatLabel,
          passenger.passengerName,
          passenger.passengerPhone,
          passenger.ticketCode ?? '',
          passenger.ticketStatus ?? '',
        ]),
      );
      return {
        buffer,
        contentType: 'text/csv; charset=utf-8',
        filename,
      };
    }

    const lines = [
      `Trip ID: ${manifest.tripId}`,
      `Departure (EAT): ${manifest.departureTimeEat}`,
      `Status: ${manifest.status}`,
      `Bus Plate: ${manifest.bus.plateNumber} | Total Seats: ${manifest.summary.totalSeats} | Boarded: ${manifest.summary.usedTickets} | Remaining Active: ${manifest.summary.pendingTickets}`,
      '',
      'Seat | Booking Ref | Passenger Name | Phone | Ticket Status',
      '------------------------------------------------------------------------',
      ...manifest.passengers.map(
        (passenger) =>
          `${passenger.seatLabel} | ${passenger.bookingReference} | ${passenger.passengerName} | ${passenger.passengerPhone} | ${passenger.ticketStatus ?? 'N/A'}`,
      ),
    ];

    return {
      buffer: buildPdfDocumentBuffer(
        `BusTicket Ethiopia - Trip Passenger Manifest (${manifest.bus.plateNumber})`,
        lines,
      ),
      contentType: 'application/pdf',
      filename,
    };
  }

  private async computeFinancialSummary(
    scope: SummaryScope,
  ): Promise<FinancialReportSummaryDto> {
    const startUtc = eatDateRangeToUtc(scope.fromDate).startUtc;
    const endUtc = eatDateRangeToUtc(scope.toDate).endUtc;
    if (startUtc.getTime() >= endUtc.getTime()) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'INVALID_DATE_RANGE',
        'fromDate must be earlier than or equal to toDate.',
      );
    }

    if (scope.operatorId && scope.routeId) {
      const route = await this.databaseService.db
        .selectFrom('direct_routes')
        .select('id')
        .where('id', '=', scope.routeId)
        .where('operator_id', '=', scope.operatorId)
        .executeTakeFirst();
      if (!route) {
        throw new DomainException(
          HttpStatus.NOT_FOUND,
          'ROUTE_NOT_FOUND',
          'Route not found for operator.',
        );
      }
    }

    if (scope.operatorId && scope.tripId) {
      const trip = await this.databaseService.db
        .selectFrom('trips')
        .select('id')
        .where('id', '=', scope.tripId)
        .where('operator_id', '=', scope.operatorId)
        .executeTakeFirst();
      if (!trip) {
        throw new DomainException(
          HttpStatus.NOT_FOUND,
          'TRIP_NOT_FOUND',
          'Trip not found for operator.',
        );
      }
    }

    let bookingsQuery = this.databaseService.db
      .selectFrom('bookings as b')
      .innerJoin('trips as t', 't.id', 'b.trip_id')
      .select([
        sql<string>`COUNT(*)::text`.as('total_bookings'),
        sql<string>`COUNT(*) FILTER (WHERE b.status IN ('CONFIRMED', 'COMPLETED'))::text`.as(
          'confirmed_bookings',
        ),
        sql<string>`COUNT(*) FILTER (WHERE b.status = 'CANCELLED')::text`.as(
          'cancelled_bookings',
        ),
      ])
      .where('b.created_at_utc', '>=', startUtc)
      .where('b.created_at_utc', '<', endUtc);

    let paymentsQuery = this.databaseService.db
      .selectFrom('payment_transactions as p')
      .innerJoin('trips as t', 't.id', 'p.trip_id')
      .select((eb) =>
        eb.fn
          .coalesce(eb.fn.sum<string>('p.amount_etb'), sql`'0'`)
          .as('gross_revenue'),
      )
      .where('p.status', 'in', [
        'SUCCESSFUL',
        'PARTIALLY_REFUNDED',
        'REFUNDED',
        'RECONCILIATION_REQUIRED',
      ])
      .where(
        sql`COALESCE(p.verified_at_utc, p.initiated_at_utc)`,
        '>=',
        startUtc,
      )
      .where(sql`COALESCE(p.verified_at_utc, p.initiated_at_utc)`, '<', endUtc);

    let refundsQuery = this.databaseService.db
      .selectFrom('refund_transactions as r')
      .innerJoin('bookings as b', 'b.id', 'r.booking_id')
      .innerJoin('trips as t', 't.id', 'b.trip_id')
      .select((eb) =>
        eb.fn
          .coalesce(eb.fn.sum<string>('r.amount_etb'), sql`'0'`)
          .as('completed_refunds'),
      )
      .where('r.status', '=', 'COMPLETED')
      .where('r.completed_at_utc', '>=', startUtc)
      .where('r.completed_at_utc', '<', endUtc);

    let occupancyQuery = this.databaseService.db
      .selectFrom('trips as t')
      .innerJoin('trip_seat_inventory as tsi', 'tsi.trip_id', 't.id')
      .select([
        sql<string>`COUNT(tsi.id)::text`.as('total_seats'),
        sql<string>`COUNT(tsi.id) FILTER (WHERE tsi.status = 'BOOKED')::text`.as(
          'booked_seats',
        ),
      ])
      .where('t.status', '!=', 'CANCELLED')
      .where((eb) =>
        eb.or([
          eb.and([
            eb('t.departure_time_utc', '>=', startUtc),
            eb('t.departure_time_utc', '<', endUtc),
          ]),
          eb.exists(
            eb
              .selectFrom('bookings as b2')
              .select('b2.id')
              .whereRef('b2.trip_id', '=', 't.id')
              .where('b2.created_at_utc', '>=', startUtc)
              .where('b2.created_at_utc', '<', endUtc),
          ),
        ]),
      );

    if (scope.operatorId) {
      bookingsQuery = bookingsQuery.where('b.operator_id', '=', scope.operatorId);
      paymentsQuery = paymentsQuery.where('p.operator_id', '=', scope.operatorId);
      refundsQuery = refundsQuery.where('r.operator_id', '=', scope.operatorId);
      occupancyQuery = occupancyQuery.where(
        't.operator_id',
        '=',
        scope.operatorId,
      );
    }

    if (scope.routeId) {
      bookingsQuery = bookingsQuery.where('t.route_id', '=', scope.routeId);
      paymentsQuery = paymentsQuery.where('t.route_id', '=', scope.routeId);
      refundsQuery = refundsQuery.where('t.route_id', '=', scope.routeId);
      occupancyQuery = occupancyQuery.where('t.route_id', '=', scope.routeId);
    }

    if (scope.tripId) {
      bookingsQuery = bookingsQuery.where('b.trip_id', '=', scope.tripId);
      paymentsQuery = paymentsQuery.where('p.trip_id', '=', scope.tripId);
      refundsQuery = refundsQuery.where('b.trip_id', '=', scope.tripId);
      occupancyQuery = occupancyQuery.where('t.id', '=', scope.tripId);
    }

    const [bookingRow, paymentRow, refundRow, occupancyRow] = await Promise.all([
      bookingsQuery.executeTakeFirstOrThrow(),
      paymentsQuery.executeTakeFirstOrThrow(),
      refundsQuery.executeTakeFirstOrThrow(),
      occupancyQuery.executeTakeFirstOrThrow(),
    ]);

    const grossRevenueEtb = Number(Number(paymentRow.gross_revenue).toFixed(2));
    const completedRefundsEtb = Number(
      Number(refundRow.completed_refunds).toFixed(2),
    );
    const netRevenueEtb = Number(
      (grossRevenueEtb - completedRefundsEtb).toFixed(2),
    );

    const totalSeats = Number(occupancyRow.total_seats);
    const bookedSeats = Number(occupancyRow.booked_seats);
    const averageOccupancyPercent =
      totalSeats > 0 ? Number(((bookedSeats / totalSeats) * 100).toFixed(2)) : 0;

    return {
      fromDate: scope.fromDate,
      toDate: scope.toDate,
      totalBookings: Number(bookingRow.total_bookings),
      confirmedBookings: Number(bookingRow.confirmed_bookings),
      cancelledBookings: Number(bookingRow.cancelled_bookings),
      averageOccupancyPercent,
      grossRevenueEtb,
      completedRefundsEtb,
      netRevenueEtb,
    };
  }
}
