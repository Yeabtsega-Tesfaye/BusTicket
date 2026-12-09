import { HttpStatus, Injectable } from '@nestjs/common';
import { DomainException } from '../../common/exceptions/domain.exception';
import { isPgUniqueViolation } from '../../common/utils/pg-errors.util';
import { DatabaseService } from '../../database/database.service';
import { AuditLogService } from '../audit/audit-log.service';
import {
  toTripStaffAssignmentDto,
  type AssignStaffToTripDto,
  type TripStaffAssignmentDto,
} from './dto/staff-assignments.dto';

/**
 * Manages tenant-scoped assignment of Operator Staff to scheduled trips for boarding verification (FR-017, BR-005).
 */
@Injectable()
export class StaffAssignmentsService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly auditLogService: AuditLogService,
  ) {}

  /**
   * Assigns an active tenant-owned OPERATOR_STAFF user to a non-finalized tenant-owned trip.
   */
  async assignStaffToTrip(
    operatorId: string,
    managerId: string,
    tripId: string,
    dto: AssignStaffToTripDto,
    ipAddress?: string | null,
  ): Promise<TripStaffAssignmentDto> {
    try {
      return await this.databaseService.withTransaction(async (trx) => {
        const trip = await trx
          .selectFrom('trips')
          .select(['id', 'operator_id', 'status'])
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
            'TRIP_ALREADY_FINALIZED',
            'Cannot assign staff to a trip that has already departed, completed, or been cancelled.',
          );
        }

        const staff = await trx
          .selectFrom('users')
          .select(['id', 'full_name', 'role', 'status'])
          .where('id', '=', dto.staffId)
          .where('operator_id', '=', operatorId)
          .where('role', '=', 'OPERATOR_STAFF')
          .executeTakeFirst();

        if (!staff) {
          throw new DomainException(
            HttpStatus.NOT_FOUND,
            'STAFF_NOT_FOUND',
            'Operator staff account not found.',
          );
        }

        if (staff.status !== 'ACTIVE') {
          throw new DomainException(
            HttpStatus.CONFLICT,
            'ACCOUNT_INACTIVE',
            'Inactive staff accounts cannot be assigned to a trip.',
          );
        }

        const existingActive = await trx
          .selectFrom('staff_trip_assignments')
          .select('id')
          .where('trip_id', '=', tripId)
          .where('staff_user_id', '=', dto.staffId)
          .where('is_active', '=', true)
          .executeTakeFirst();

        if (existingActive) {
          throw new DomainException(
            HttpStatus.CONFLICT,
            'STAFF_ALREADY_ASSIGNED',
            'Staff member is already actively assigned to this trip.',
          );
        }

        const inserted = await trx
          .insertInto('staff_trip_assignments')
          .values({
            trip_id: tripId,
            staff_user_id: dto.staffId,
            operator_id: operatorId,
            assigned_by_manager_id: managerId,
            is_active: true,
          })
          .returningAll()
          .executeTakeFirstOrThrow();

        await this.auditLogService.record(
          {
            actorId: managerId,
            actorRole: 'OPERATOR_MANAGER',
            operatorId,
            actionType: 'STAFF_ASSIGNED_TO_TRIP',
            targetEntityType: 'StaffTripAssignment',
            targetEntityId: inserted.id,
            ipAddress,
            metadata: {
              tripId,
              staffId: dto.staffId,
              staffName: staff.full_name,
            },
          },
          trx,
        );

        return toTripStaffAssignmentDto(inserted);
      });
    } catch (error) {
      if (isPgUniqueViolation(error, 'uq_active_staff_trip_assignment')) {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'STAFF_ALREADY_ASSIGNED',
          'Staff member is already actively assigned to this trip.',
        );
      }
      throw error;
    }
  }

  /**
   * Soft-unassigns an Operator Staff member from a tenant-owned trip (`is_active = FALSE`).
   */
  async unassignStaffFromTrip(
    operatorId: string,
    managerId: string,
    tripId: string,
    staffId: string,
    ipAddress?: string | null,
  ): Promise<void> {
    await this.databaseService.withTransaction(async (trx) => {
      const trip = await trx
        .selectFrom('trips')
        .select('id')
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

      const activeAssignment = await trx
        .selectFrom('staff_trip_assignments')
        .select('id')
        .where('trip_id', '=', tripId)
        .where('staff_user_id', '=', staffId)
        .where('is_active', '=', true)
        .forUpdate()
        .executeTakeFirst();

      if (!activeAssignment) {
        throw new DomainException(
          HttpStatus.NOT_FOUND,
          'ASSIGNMENT_NOT_FOUND',
          'Active staff trip assignment not found.',
        );
      }

      await trx
        .updateTable('staff_trip_assignments')
        .set({ is_active: false })
        .where('id', '=', activeAssignment.id)
        .execute();

      await this.auditLogService.record(
        {
          actorId: managerId,
          actorRole: 'OPERATOR_MANAGER',
          operatorId,
          actionType: 'STAFF_UNASSIGNED_FROM_TRIP',
          targetEntityType: 'StaffTripAssignment',
          targetEntityId: activeAssignment.id,
          ipAddress,
          metadata: {
            tripId,
            staffId,
          },
        },
        trx,
      );
    });
  }
}
