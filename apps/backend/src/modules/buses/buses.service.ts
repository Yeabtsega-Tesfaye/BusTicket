import { HttpStatus, Injectable } from '@nestjs/common';
import {
  buildPaginationMeta,
  type PaginationMeta,
} from '../../common/dto/pagination-query.dto';
import { DomainException } from '../../common/exceptions/domain.exception';
import { hasActiveBookedTrips } from '../../common/utils/active-trip-guard.util';
import { isPgUniqueViolation } from '../../common/utils/pg-errors.util';
import { DatabaseService } from '../../database/database.service';
import { AuditLogService } from '../audit/audit-log.service';
import {
  toBusDto,
  toSeatLayoutResponseDto,
  type BusDto,
  type CreateBusDto,
  type ListBusesQueryDto,
  type SeatLayoutDto,
  type SeatLayoutResponseDto,
  type UpdateBusDto,
} from './dto/buses.dto';
import { validateSeatLayoutOrThrow } from './seat-layout.validator';

/**
 * Manages tenant-scoped buses and seat layout immutability (FR-019..FR-022, FR-040..FR-041).
 */
@Injectable()
export class BusesService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly auditLogService: AuditLogService,
  ) {}

  /**
   * Registers a new bus owned by the operator with globally unique plate number (BR-010).
   */
  async registerBus(
    operatorId: string,
    managerId: string,
    dto: CreateBusDto,
    ipAddress?: string | null,
  ): Promise<BusDto> {
    const plateNumber = dto.plateNumber.trim().toUpperCase();
    const model = dto.model.trim();

    try {
      return await this.databaseService.withTransaction(async (trx) => {
        const existingPlate = await trx
          .selectFrom('buses')
          .select('id')
          .where('plate_number', '=', plateNumber)
          .executeTakeFirst();

        if (existingPlate) {
          throw new DomainException(
            HttpStatus.CONFLICT,
            'DUPLICATE_PLATE_NUMBER',
            'A bus with this plate number is already registered.',
          );
        }

        const inserted = await trx
          .insertInto('buses')
          .values({
            operator_id: operatorId,
            plate_number: plateNumber,
            model,
            bus_class: dto.busClass,
            total_capacity: dto.seatCapacity,
            status: 'ACTIVE',
          })
          .returningAll()
          .executeTakeFirstOrThrow();

        await this.auditLogService.record(
          {
            actorId: managerId,
            actorRole: 'OPERATOR_MANAGER',
            operatorId,
            actionType: 'BUS_REGISTERED',
            targetEntityType: 'Bus',
            targetEntityId: inserted.id,
            ipAddress,
            metadata: {
              plateNumber,
              busClass: dto.busClass,
              seatCapacity: dto.seatCapacity,
            },
          },
          trx,
        );

        return toBusDto(inserted);
      });
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'DUPLICATE_PLATE_NUMBER',
          'A bus with this plate number is already registered.',
        );
      }
      throw error;
    }
  }

  /**
   * Lists and filters buses belonging exclusively to the authenticated operator (FR-022, BR-005).
   */
  async listOperatorBuses(
    operatorId: string,
    query: ListBusesQueryDto,
  ): Promise<{ data: BusDto[]; pagination: PaginationMeta }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    let countQuery = this.databaseService.db
      .selectFrom('buses')
      .select((eb) => eb.fn.count<string>('id').as('total'))
      .where('operator_id', '=', operatorId);

    let rowsQuery = this.databaseService.db
      .selectFrom('buses')
      .selectAll()
      .where('operator_id', '=', operatorId);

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

    return {
      data: rows.map(toBusDto),
      pagination: buildPaginationMeta(page, limit, Number(countRow.total)),
    };
  }

  /**
   * Updates bus metadata or operational status; blocks deactivation if future booked trips exist (FR-020, FR-021, BR-016).
   */
  async updateBus(
    operatorId: string,
    managerId: string,
    busId: string,
    dto: UpdateBusDto,
    ipAddress?: string | null,
  ): Promise<BusDto> {
    if (
      dto.model === undefined &&
      dto.busClass === undefined &&
      dto.status === undefined
    ) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'At least one bus field must be provided for update.',
      );
    }

    return this.databaseService.withTransaction(async (trx) => {
      const existing = await trx
        .selectFrom('buses')
        .selectAll()
        .where('id', '=', busId)
        .where('operator_id', '=', operatorId)
        .forUpdate()
        .executeTakeFirst();

      if (!existing) {
        throw new DomainException(
          HttpStatus.NOT_FOUND,
          'BUS_NOT_FOUND',
          'Bus not found.',
        );
      }

      const deactivating =
        dto.status !== undefined &&
        dto.status !== 'ACTIVE' &&
        existing.status === 'ACTIVE';

      if (deactivating) {
        const hasBooked = await hasActiveBookedTrips(trx, {
          operatorId,
          busId,
        });
        if (hasBooked) {
          throw new DomainException(
            HttpStatus.CONFLICT,
            'BUS_HAS_ACTIVE_BOOKED_TRIPS',
            'Cannot deactivate or place bus in maintenance while assigned to future trips with active holds or bookings.',
          );
        }
      }

      const updated = await trx
        .updateTable('buses')
        .set({
          model: dto.model?.trim() ?? existing.model,
          bus_class: dto.busClass ?? existing.bus_class,
          status: dto.status ?? existing.status,
          updated_at_utc: new Date(),
        })
        .where('id', '=', busId)
        .where('operator_id', '=', operatorId)
        .returningAll()
        .executeTakeFirstOrThrow();

      await this.auditLogService.record(
        {
          actorId: managerId,
          actorRole: 'OPERATOR_MANAGER',
          operatorId,
          actionType: 'BUS_UPDATED',
          targetEntityType: 'Bus',
          targetEntityId: busId,
          ipAddress,
          metadata: {
            previousStatus: existing.status,
            newStatus: updated.status,
          },
        },
        trx,
      );

      return toBusDto(updated);
    });
  }

  /**
   * Configures a bus seating grid atomically; blocked if future published trips hold active holds/bookings (BR-011, BR-012).
   */
  async configureSeatLayout(
    operatorId: string,
    managerId: string,
    busId: string,
    dto: SeatLayoutDto,
    ipAddress?: string | null,
  ): Promise<SeatLayoutResponseDto> {
    return this.databaseService.withTransaction(async (trx) => {
      const bus = await trx
        .selectFrom('buses')
        .selectAll()
        .where('id', '=', busId)
        .where('operator_id', '=', operatorId)
        .forUpdate()
        .executeTakeFirst();

      if (!bus) {
        throw new DomainException(
          HttpStatus.NOT_FOUND,
          'BUS_NOT_FOUND',
          'Bus not found.',
        );
      }

      const validatedCells = validateSeatLayoutOrThrow(
        bus.total_capacity,
        dto,
      );

      const lockedByTrips = await hasActiveBookedTrips(trx, {
        operatorId,
        busId,
      });
      if (lockedByTrips) {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'SEAT_LAYOUT_LOCKED',
          'Seat layout cannot be modified while the bus is assigned to future trips with active holds or bookings.',
        );
      }

      await trx
        .deleteFrom('bus_seat_templates')
        .where('bus_id', '=', busId)
        .execute();

      const insertedCells = await trx
        .insertInto('bus_seat_templates')
        .values(
          validatedCells.map((cell) => ({
            bus_id: busId,
            row_number: cell.rowNumber,
            col_number: cell.columnNumber,
            cell_type: cell.cellType,
            seat_label: cell.seatLabel,
            position_type: cell.positionType,
          })),
        )
        .returningAll()
        .execute();

      await trx
        .updateTable('buses')
        .set({
          grid_rows: dto.rows,
          grid_columns: dto.columns,
          updated_at_utc: new Date(),
        })
        .where('id', '=', busId)
        .where('operator_id', '=', operatorId)
        .execute();

      await this.auditLogService.record(
        {
          actorId: managerId,
          actorRole: 'OPERATOR_MANAGER',
          operatorId,
          actionType: 'BUS_SEAT_LAYOUT_UPDATED',
          targetEntityType: 'Bus',
          targetEntityId: busId,
          ipAddress,
          metadata: {
            rows: dto.rows,
            columns: dto.columns,
            seatCapacity: bus.total_capacity,
          },
        },
        trx,
      );

      insertedCells.sort(
        (a, b) => a.row_number - b.row_number || a.col_number - b.col_number,
      );

      return toSeatLayoutResponseDto(dto.rows, dto.columns, insertedCells);
    });
  }

  /**
   * Retrieves the configured seating grid template for an operator-owned bus (FR-040).
   */
  async getSeatLayout(
    operatorId: string,
    busId: string,
  ): Promise<SeatLayoutResponseDto> {
    const bus = await this.databaseService.db
      .selectFrom('buses')
      .select(['id', 'grid_rows', 'grid_columns'])
      .where('id', '=', busId)
      .where('operator_id', '=', operatorId)
      .executeTakeFirst();

    if (!bus) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'BUS_NOT_FOUND',
        'Bus not found.',
      );
    }

    if (bus.grid_rows === null || bus.grid_columns === null) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'SEAT_LAYOUT_NOT_CONFIGURED',
        'Bus seating layout has not been configured yet.',
      );
    }

    const cells = await this.databaseService.db
      .selectFrom('bus_seat_templates')
      .selectAll()
      .where('bus_id', '=', busId)
      .orderBy('row_number', 'asc')
      .orderBy('col_number', 'asc')
      .execute();

    return toSeatLayoutResponseDto(bus.grid_rows, bus.grid_columns, cells);
  }
}
