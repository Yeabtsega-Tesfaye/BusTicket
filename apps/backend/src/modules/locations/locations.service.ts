import { HttpStatus, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { DomainException } from '../../common/exceptions/domain.exception';
import { isPgUniqueViolation } from '../../common/utils/pg-errors.util';
import { DatabaseService } from '../../database/database.service';
import { AuditLogService } from '../audit/audit-log.service';
import {
  toLocationDto,
  type CreateLocationDto,
  type LocationDto,
  type UpdateLocationDto,
} from './dto/locations.dto';

/**
 * Manages standardized bilingual Ethiopian city and terminal locations (FR-023..FR-025, FR-107).
 */
@Injectable()
export class LocationsService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly auditLogService: AuditLogService,
  ) {}

  /**
   * Lists standardized locations (including INACTIVE ones for System Administrators), optionally filtered.
   */
  async listAllLocations(query: {
    search?: string;
    status?: 'ACTIVE' | 'INACTIVE';
  }): Promise<{ data: LocationDto[] }> {
    let builder = this.databaseService.db.selectFrom('locations').selectAll();

    if (query.status) {
      builder = builder.where('is_active', '=', query.status === 'ACTIVE');
    }

    const trimmedSearch = query.search?.trim();
    if (trimmedSearch && trimmedSearch.length > 0) {
      const pattern = `%${trimmedSearch}%`;
      builder = builder.where((eb) =>
        eb.or([
          eb('name_en', 'ilike', pattern),
          eb('name_am', 'ilike', pattern),
          eb('terminal_name_en', 'ilike', pattern),
          eb('terminal_name_am', 'ilike', pattern),
        ]),
      );
    }

    const rows = await builder
      .orderBy('name_en', 'asc')
      .orderBy('terminal_name_en', 'asc')
      .execute();

    return {
      data: rows.map(toLocationDto),
    };
  }

  /**
   * Lists active standardized locations, optionally filtered by English or Amharic text.
   */
  async listActiveLocations(search?: string): Promise<{ data: LocationDto[] }> {
    return this.listAllLocations({ search, status: 'ACTIVE' });
  }

  /**
   * Creates a standardized bilingual location and records an immutable audit log entry.
   */
  async createLocation(
    dto: CreateLocationDto,
    adminId: string,
    ipAddress?: string | null,
  ): Promise<LocationDto> {
    const nameEn = dto.nameEn.trim();
    const nameAm = dto.nameAm.trim();
    const region = dto.region.trim();
    const terminalNameEn = dto.terminalNameEn.trim();
    const terminalNameAm = dto.terminalNameAm.trim();

    try {
      return await this.databaseService.withTransaction(async (trx) => {
        const duplicate = await trx
          .selectFrom('locations')
          .select('id')
          .where(sql<boolean>`LOWER(name_en) = LOWER(${nameEn})`)
          .where(
            sql<boolean>`LOWER(terminal_name_en) = LOWER(${terminalNameEn})`,
          )
          .executeTakeFirst();

        if (duplicate) {
          throw new DomainException(
            HttpStatus.CONFLICT,
            'LOCATION_EXISTS',
            'A standardized location with this English city and terminal name already exists.',
          );
        }

        const inserted = await trx
          .insertInto('locations')
          .values({
            name_en: nameEn,
            name_am: nameAm,
            region,
            terminal_name_en: terminalNameEn,
            terminal_name_am: terminalNameAm,
            is_active: true,
          })
          .returningAll()
          .executeTakeFirstOrThrow();

        await this.auditLogService.record(
          {
            actorId: adminId,
            actorRole: 'SYSTEM_ADMIN',
            actionType: 'LOCATION_CREATED',
            targetEntityType: 'Location',
            targetEntityId: inserted.id,
            ipAddress,
            metadata: { nameEn, terminalNameEn, region },
          },
          trx,
        );

        return toLocationDto(inserted);
      });
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'LOCATION_EXISTS',
          'A standardized location with this English city and terminal name already exists.',
        );
      }
      throw error;
    }
  }

  /**
   * Updates or soft-deactivates a standardized location while preserving historical route integrity.
   */
  async updateLocation(
    locationId: string,
    dto: UpdateLocationDto,
    adminId: string,
    ipAddress?: string | null,
  ): Promise<LocationDto> {
    if (
      dto.nameEn === undefined &&
      dto.nameAm === undefined &&
      dto.region === undefined &&
      dto.terminalNameEn === undefined &&
      dto.terminalNameAm === undefined &&
      dto.status === undefined
    ) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'At least one location field must be provided for update.',
      );
    }

    try {
      return await this.databaseService.withTransaction(async (trx) => {
        const existing = await trx
          .selectFrom('locations')
          .selectAll()
          .where('id', '=', locationId)
          .forUpdate()
          .executeTakeFirst();

        if (!existing) {
          throw new DomainException(
            HttpStatus.NOT_FOUND,
            'LOCATION_NOT_FOUND',
            'Location not found.',
          );
        }

        const nextNameEn = dto.nameEn?.trim() ?? existing.name_en;
        const nextTerminalEn =
          dto.terminalNameEn?.trim() ?? existing.terminal_name_en;

        const duplicate = await trx
          .selectFrom('locations')
          .select('id')
          .where('id', '!=', locationId)
          .where(sql<boolean>`LOWER(name_en) = LOWER(${nextNameEn})`)
          .where(
            sql<boolean>`LOWER(terminal_name_en) = LOWER(${nextTerminalEn})`,
          )
          .executeTakeFirst();

        if (duplicate) {
          throw new DomainException(
            HttpStatus.CONFLICT,
            'LOCATION_EXISTS',
            'Another location with this city and terminal name already exists.',
          );
        }

        const nextIsActive =
          dto.status !== undefined
            ? dto.status === 'ACTIVE'
            : existing.is_active;

        const updated = await trx
          .updateTable('locations')
          .set({
            name_en: nextNameEn,
            name_am: dto.nameAm?.trim() ?? existing.name_am,
            region: dto.region?.trim() ?? existing.region,
            terminal_name_en: nextTerminalEn,
            terminal_name_am:
              dto.terminalNameAm?.trim() ?? existing.terminal_name_am,
            is_active: nextIsActive,
            updated_at_utc: new Date(),
          })
          .where('id', '=', locationId)
          .returningAll()
          .executeTakeFirstOrThrow();

        const actionType =
          existing.is_active && !nextIsActive
            ? 'LOCATION_DEACTIVATED'
            : 'LOCATION_UPDATED';

        await this.auditLogService.record(
          {
            actorId: adminId,
            actorRole: 'SYSTEM_ADMIN',
            actionType,
            targetEntityType: 'Location',
            targetEntityId: updated.id,
            ipAddress,
            metadata: {
              previousStatus: existing.is_active ? 'ACTIVE' : 'INACTIVE',
              newStatus: updated.is_active ? 'ACTIVE' : 'INACTIVE',
            },
          },
          trx,
        );

        return toLocationDto(updated);
      });
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'LOCATION_EXISTS',
          'Another location with this city and terminal name already exists.',
        );
      }
      throw error;
    }
  }
}
