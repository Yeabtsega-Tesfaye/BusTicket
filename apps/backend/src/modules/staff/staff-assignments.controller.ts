import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import {
  CurrentUser,
  RequireApprovedOperator,
  Roles,
  TenantOperatorId,
  TenantScoped,
  type AuthenticatedUser,
} from '../../common/decorators/auth.decorators';
import {
  AssignStaffToTripDto,
  type TripStaffAssignmentDetailDto,
  type TripStaffAssignmentDto,
} from './dto/staff-assignments.dto';
import { StaffAssignmentsService } from './staff-assignments.service';

@ApiTags('4. Staff Management')
@ApiBearerAuth('BearerAuth')
@Roles('OPERATOR_MANAGER')
@TenantScoped()
@Controller('operator/trips/:tripId/staff-assignments')
export class StaffAssignmentsController {
  constructor(
    private readonly staffAssignmentsService: StaffAssignmentsService,
  ) {}

  /**
   * Lists active Operator Staff members assigned to a tenant-owned trip (FR-017).
   */
  @Get()
  @ApiOperation({ summary: 'List active Operator Staff assigned to a trip' })
  @ApiOkResponse({ description: 'Assigned trip staff members.' })
  async listAssignedStaff(
    @TenantOperatorId() operatorId: string,
    @Param('tripId', new ParseUUIDPipe()) tripId: string,
  ): Promise<{ data: TripStaffAssignmentDetailDto[] }> {
    return this.staffAssignmentsService.listTripStaffAssignments(
      operatorId,
      tripId,
    );
  }

  /**
   * Assigns an active tenant-owned Operator Staff account to a trip (FR-017).
   */
  @Post()
  @RequireApprovedOperator()
  @ApiOperation({ summary: 'Assign Operator Staff to a trip' })
  @ApiCreatedResponse({ description: 'Staff assigned to trip.' })
  async assignStaff(
    @TenantOperatorId() operatorId: string,
    @CurrentUser() manager: AuthenticatedUser,
    @Param('tripId', new ParseUUIDPipe()) tripId: string,
    @Body() dto: AssignStaffToTripDto,
    @Req() req: Request,
  ): Promise<TripStaffAssignmentDto> {
    return this.staffAssignmentsService.assignStaffToTrip(
      operatorId,
      manager.sub,
      tripId,
      dto,
      req.ip,
    );
  }

  /**
   * Unassigns Operator Staff from a trip (`is_active = false`); permitted even when suspended for operational adjustments (BR-008).
   */
  @Delete(':staffId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Unassign Operator Staff from a trip' })
  @ApiNoContentResponse({ description: 'Staff unassigned from trip.' })
  async unassignStaff(
    @TenantOperatorId() operatorId: string,
    @CurrentUser() manager: AuthenticatedUser,
    @Param('tripId', new ParseUUIDPipe()) tripId: string,
    @Param('staffId', new ParseUUIDPipe()) staffId: string,
    @Req() req: Request,
  ): Promise<void> {
    await this.staffAssignmentsService.unassignStaffFromTrip(
      operatorId,
      manager.sub,
      tripId,
      staffId,
      req.ip,
    );
  }
}
