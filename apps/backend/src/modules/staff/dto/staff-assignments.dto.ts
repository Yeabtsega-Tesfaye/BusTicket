import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import type { Selectable } from 'kysely';
import type { StaffTripAssignmentsTable } from '../../../database/database.types';

export class AssignStaffToTripDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  staffId!: string;
}

export interface TripStaffAssignmentDto {
  id: string;
  tripId: string;
  staffId: string;
  operatorId: string;
  assignedByManagerId: string;
  isActive: boolean;
  assignedAtUtc: string;
}

export interface TripStaffAssignmentDetailDto extends TripStaffAssignmentDto {
  staffFullName: string;
  staffEmail: string | null;
  staffPhone: string | null;
}

export function toTripStaffAssignmentDto(
  row: Selectable<StaffTripAssignmentsTable>,
): TripStaffAssignmentDto {
  return {
    id: row.id,
    tripId: row.trip_id,
    staffId: row.staff_user_id,
    operatorId: row.operator_id,
    assignedByManagerId: row.assigned_by_manager_id,
    isActive: row.is_active,
    assignedAtUtc: row.assigned_at_utc.toISOString(),
  };
}
