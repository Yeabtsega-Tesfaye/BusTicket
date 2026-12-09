import { HttpStatus, Injectable } from '@nestjs/common';
import type { Selectable, Transaction } from 'kysely';
import {
  buildPaginationMeta,
  type PaginationMeta,
} from '../../common/dto/pagination-query.dto';
import { DomainException } from '../../common/exceptions/domain.exception';
import { hasActiveBookedTrips } from '../../common/utils/active-trip-guard.util';
import { isPgUniqueViolation } from '../../common/utils/pg-errors.util';
import { DatabaseService } from '../../database/database.service';
import type {
  Database,
  DirectRoutesTable,
  LocationsTable,
} from '../../database/database.types';
import { AuditLogService } from '../audit/audit-log.service';
import { toLocationDto } from '../locations/dto/locations.dto';
import type {
  CreateDirectRouteDto,
  DirectRouteDto,
  ListRoutesQueryDto,
  UpdateDirectRouteDto,
} from './dto/routes.dto';

/**
 * Manages tenant-scoped direct point-to-point routes without intermediate stops (FR-026..FR-029, BR-013..BR-016).
 */
@Injectable()
export class RoutesService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly auditLogService: AuditLogService,
  ) {}

  /**
   * Creates an active direct route after checking distinctness, active locations, and operator uniqueness.
   */
  async createDirectRoute(
    operatorId: string,
    managerId: string,
    dto: CreateDirectRouteDto,
    ipAddress?: string | null,
  ): Promise<DirectRouteDto> {
    if (dto.originLocationId === dto.destinationLocationId) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'SAME_ORIGIN_DESTINATION',
        'Origin and destination locations must be distinct.',
      );
    }

    try {
      return await this.databaseService.withTransaction(async (trx) => {
        const { origin, destination } = await this.loadLocationPair(
          trx,
          dto.originLocationId,
          dto.destinationLocationId,
        );

        if (!origin.is_active || !destination.is_active) {
          throw new DomainException(
            HttpStatus.BAD_REQUEST,
            'INACTIVE_LOCATION',
            'Both origin and destination locations must be active.',
          );
        }

        const existingActive = await trx
          .selectFrom('direct_routes')
          .select('id')
          .where('operator_id', '=', operatorId)
          .where('origin_location_id', '=', dto.originLocationId)
          .where('destination_location_id', '=', dto.destinationLocationId)
          .where('is_active', '=', true)
          .executeTakeFirst();

        if (existingActive) {
          throw new DomainException(
            HttpStatus.CONFLICT,
            'DUPLICATE_DIRECT_ROUTE',
            'An active direct route with identical origin and destination already exists for this operator.',
          );
        }

        const inserted = await trx
          .insertInto('direct_routes')
          .values({
            operator_id: operatorId,
            origin_location_id: dto.originLocationId,
            destination_location_id: dto.destinationLocationId,
            estimated_duration_min: dto.estimatedDurationMinutes,
            distance_km: dto.distanceKm.toFixed(2),
            is_active: true,
          })
          .returningAll()
          .executeTakeFirstOrThrow();

        await this.auditLogService.record(
          {
            actorId: managerId,
            actorRole: 'OPERATOR_MANAGER',
            operatorId,
            actionType: 'ROUTE_CREATED',
            targetEntityType: 'DirectRoute',
            targetEntityId: inserted.id,
            ipAddress,
            metadata: {
              originLocationId: dto.originLocationId,
              destinationLocationId: dto.destinationLocationId,
            },
          },
          trx,
        );

        return this.toDirectRouteDto(inserted, origin, destination);
      });
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'DUPLICATE_DIRECT_ROUTE',
          'An active direct route with identical origin and destination already exists for this operator.',
        );
      }
      throw error;
    }
  }

  /**
   * Lists and filters direct routes owned exclusively by the authenticated operator (FR-028, BR-005).
   */
  async listOperatorRoutes(
    operatorId: string,
    query: ListRoutesQueryDto,
  ): Promise<{ data: DirectRouteDto[]; pagination: PaginationMeta }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    let countQuery = this.databaseService.db
      .selectFrom('direct_routes')
      .select((eb) => eb.fn.count<string>('id').as('total'))
      .where('operator_id', '=', operatorId);

    let rowsQuery = this.databaseService.db
      .selectFrom('direct_routes')
      .selectAll()
      .where('operator_id', '=', operatorId);

    if (query.status) {
      const isActive = query.status === 'ACTIVE';
      countQuery = countQuery.where('is_active', '=', isActive);
      rowsQuery = rowsQuery.where('is_active', '=', isActive);
    }

    const [countRow, routes] = await Promise.all([
      countQuery.executeTakeFirstOrThrow(),
      rowsQuery
        .orderBy('created_at_utc', 'desc')
        .limit(limit)
        .offset(offset)
        .execute(),
    ]);

    if (routes.length === 0) {
      return {
        data: [],
        pagination: buildPaginationMeta(page, limit, Number(countRow.total)),
      };
    }

    const locationIds = Array.from(
      new Set(
        routes.flatMap((r) => [r.origin_location_id, r.destination_location_id]),
      ),
    );
    const locations = await this.databaseService.db
      .selectFrom('locations')
      .selectAll()
      .where('id', 'in', locationIds)
      .execute();
    const locMap = new Map(locations.map((loc) => [loc.id, loc]));

    const data = routes.map((route) => {
      const origin = locMap.get(route.origin_location_id);
      const dest = locMap.get(route.destination_location_id);
      if (!origin || !dest) {
        throw new DomainException(
          HttpStatus.INTERNAL_SERVER_ERROR,
          'INTERNAL_SERVER_ERROR',
          'Route location reference integrity failure.',
        );
      }
      return this.toDirectRouteDto(route, origin, dest);
    });

    return {
      data,
      pagination: buildPaginationMeta(page, limit, Number(countRow.total)),
    };
  }

  /**
   * Updates non-breaking route metadata or deactivates a route; blocks deactivation if future booked trips exist (FR-029, BR-016).
   */
  async updateDirectRoute(
    operatorId: string,
    managerId: string,
    routeId: string,
    dto: UpdateDirectRouteDto,
    ipAddress?: string | null,
  ): Promise<DirectRouteDto> {
    if (
      dto.estimatedDurationMinutes === undefined &&
      dto.distanceKm === undefined &&
      dto.status === undefined
    ) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'At least one route field must be provided for update.',
      );
    }

    try {
      return await this.databaseService.withTransaction(async (trx) => {
        const existing = await trx
          .selectFrom('direct_routes')
          .selectAll()
          .where('id', '=', routeId)
          .where('operator_id', '=', operatorId)
          .forUpdate()
          .executeTakeFirst();

        if (!existing) {
          throw new DomainException(
            HttpStatus.NOT_FOUND,
            'ROUTE_NOT_FOUND',
            'Direct route not found.',
          );
        }

        const nextIsActive =
          dto.status !== undefined
            ? dto.status === 'ACTIVE'
            : existing.is_active;

        if (existing.is_active && !nextIsActive) {
          const hasBooked = await hasActiveBookedTrips(trx, {
            operatorId,
            routeId,
          });
          if (hasBooked) {
            throw new DomainException(
              HttpStatus.CONFLICT,
              'ROUTE_HAS_ACTIVE_BOOKED_TRIPS',
              'Cannot deactivate route while referenced by future trips with active holds or bookings.',
            );
          }
        }

        const updated = await trx
          .updateTable('direct_routes')
          .set({
            estimated_duration_min:
              dto.estimatedDurationMinutes ?? existing.estimated_duration_min,
            distance_km:
              dto.distanceKm !== undefined
                ? dto.distanceKm.toFixed(2)
                : existing.distance_km,
            is_active: nextIsActive,
            updated_at_utc: new Date(),
          })
          .where('id', '=', routeId)
          .where('operator_id', '=', operatorId)
          .returningAll()
          .executeTakeFirstOrThrow();

        const { origin, destination } = await this.loadLocationPair(
          trx,
          updated.origin_location_id,
          updated.destination_location_id,
        );

        await this.auditLogService.record(
          {
            actorId: managerId,
            actorRole: 'OPERATOR_MANAGER',
            operatorId,
            actionType:
              existing.is_active && !nextIsActive
                ? 'ROUTE_DEACTIVATED'
                : 'ROUTE_UPDATED',
            targetEntityType: 'DirectRoute',
            targetEntityId: routeId,
            ipAddress,
            metadata: {
              previousStatus: existing.is_active ? 'ACTIVE' : 'INACTIVE',
              newStatus: updated.is_active ? 'ACTIVE' : 'INACTIVE',
            },
          },
          trx,
        );

        return this.toDirectRouteDto(updated, origin, destination);
      });
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'DUPLICATE_DIRECT_ROUTE',
          'Another active direct route with identical origin and destination already exists.',
        );
      }
      throw error;
    }
  }

  private async loadLocationPair(
    trx: Transaction<Database>,
    originId: string,
    destinationId: string,
  ): Promise<{
    origin: Selectable<LocationsTable>;
    destination: Selectable<LocationsTable>;
  }> {
    const rows = await trx
      .selectFrom('locations')
      .selectAll()
      .where('id', 'in', [originId, destinationId])
      .execute();

    const origin = rows.find((loc) => loc.id === originId);
    const destination = rows.find((loc) => loc.id === destinationId);
    if (!origin || !destination) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'LOCATION_NOT_FOUND',
        'Origin or destination location not found.',
      );
    }
    return { origin, destination };
  }

  private toDirectRouteDto(
    route: Selectable<DirectRoutesTable>,
    origin: Selectable<LocationsTable>,
    destination: Selectable<LocationsTable>,
  ): DirectRouteDto {
    return {
      id: route.id,
      operatorId: route.operator_id,
      origin: toLocationDto(origin),
      destination: toLocationDto(destination),
      estimatedDurationMinutes: route.estimated_duration_min,
      distanceKm:
        route.distance_km !== null ? Number(route.distance_km) : null,
      status: route.is_active ? 'ACTIVE' : 'INACTIVE',
    };
  }
}
