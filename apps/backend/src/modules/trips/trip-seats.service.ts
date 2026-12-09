import { HttpStatus, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { DomainException } from '../../common/exceptions/domain.exception';
import { PlatformPolicyService } from '../../common/services/platform-policy.service';
import { expireSeatHoldsByIds } from '../../common/utils/hold-cleanup.util';
import { DatabaseService } from '../../database/database.service';
import type { SeatStatus } from '../../database/database.types';
import type {
  TripSeatAvailabilityResponseDto,
  TripSeatCellDto,
} from './dto/trips.dto';
import { buildSeatTalkBackLabels } from './utils/talkback-label.util';

/**
 * Returns live 2D seat availability grid with localized EN/AM TalkBack labels (`FR-047`, `FR-103`)
 * and opportunistic expiration of overdue seat holds.
 */
@Injectable()
export class TripSeatsService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly platformPolicyService: PlatformPolicyService,
  ) {}

  async getTripSeats(tripId: string): Promise<TripSeatAvailabilityResponseDto> {
    const tripRecord = await this.databaseService.db
      .selectFrom('trips as t')
      .innerJoin('operators as op', 'op.id', 't.operator_id')
      .innerJoin('direct_routes as dr', 'dr.id', 't.route_id')
      .innerJoin('buses as b', 'b.id', 't.bus_id')
      .select([
        't.id',
        't.status',
        't.departure_time_utc',
        'op.status as operator_status',
        'dr.is_active as route_is_active',
        'b.id as bus_id',
        'b.bus_class',
        'b.status as bus_status',
        'b.grid_rows',
        'b.grid_columns',
      ])
      .where('t.id', '=', tripId)
      .executeTakeFirst();

    if (!tripRecord) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'TRIP_NOT_FOUND',
        'Trip not found.',
      );
    }

    const policy = await this.platformPolicyService.getPolicy();
    const minDepartureMs = Date.now() + policy.bookingCutoffMinutes * 60_000;
    const isBookable =
      tripRecord.status === 'PUBLISHED' &&
      tripRecord.operator_status === 'APPROVED' &&
      tripRecord.route_is_active &&
      tripRecord.bus_status === 'ACTIVE' &&
      tripRecord.departure_time_utc.getTime() > minDepartureMs;

    if (!isBookable) {
      throw new DomainException(
        HttpStatus.GONE,
        'TRIP_NOT_BOOKABLE',
        'This trip is not open for booking or has passed the pre-departure booking cutoff.',
      );
    }

    return this.databaseService.withTransaction(async (trx) => {
      const now = new Date();

      const expiredHoldRows = await trx
        .selectFrom('seat_holds')
        .select('id')
        .where('trip_id', '=', tripId)
        .where('status', '=', 'ACTIVE')
        .where('expires_at_utc', '<=', now)
        .forUpdate()
        .skipLocked()
        .execute();

      await expireSeatHoldsByIds(
        trx,
        expiredHoldRows.map((h) => h.id),
        now,
      );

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
        .where('hold_expires_at_utc', '<=', now)
        .execute();

      const [templates, inventoryRows] = await Promise.all([
        trx
          .selectFrom('bus_seat_templates')
          .selectAll()
          .where('bus_id', '=', tripRecord.bus_id)
          .orderBy('row_number', 'asc')
          .orderBy('col_number', 'asc')
          .execute(),
        trx
          .selectFrom('trip_seat_inventory')
          .select(['seat_label', 'status', 'hold_expires_at_utc'])
          .where('trip_id', '=', tripId)
          .execute(),
      ]);

      const inventoryByLabel = new Map(
        inventoryRows.map((row) => [row.seat_label, row]),
      );

      const seats: TripSeatCellDto[] = templates.map((cell) => {
        if (cell.cell_type !== 'SEAT') {
          const labels = buildSeatTalkBackLabels({
            rowNumber: cell.row_number,
            columnNumber: cell.col_number,
            cellType: cell.cell_type,
            seatLabel: null,
            positionType: null,
            state: null,
          });
          return {
            seatLabel: null,
            rowNumber: cell.row_number,
            columnNumber: cell.col_number,
            cellType: cell.cell_type,
            positionType: null,
            state: null,
            ...labels,
          };
        }

        const inv = cell.seat_label
          ? inventoryByLabel.get(cell.seat_label)
          : undefined;
        let effectiveState: SeatStatus = inv?.status ?? 'AVAILABLE';
        if (
          effectiveState === 'HELD' &&
          inv?.hold_expires_at_utc !== null &&
          inv?.hold_expires_at_utc !== undefined &&
          inv.hold_expires_at_utc <= now
        ) {
          effectiveState = 'AVAILABLE';
        }

        const labels = buildSeatTalkBackLabels({
          rowNumber: cell.row_number,
          columnNumber: cell.col_number,
          cellType: 'SEAT',
          seatLabel: cell.seat_label,
          positionType: cell.position_type,
          state: effectiveState,
        });

        return {
          seatLabel: cell.seat_label,
          rowNumber: cell.row_number,
          columnNumber: cell.col_number,
          cellType: cell.cell_type,
          positionType: cell.position_type,
          state: effectiveState,
          ...labels,
        };
      });

      return {
        tripId: tripRecord.id,
        bus: {
          id: tripRecord.bus_id,
          busClass: tripRecord.bus_class,
          layoutRows: tripRecord.grid_rows ?? 0,
          layoutColumns: tripRecord.grid_columns ?? 0,
        },
        seats,
      };
    });
  }
}
