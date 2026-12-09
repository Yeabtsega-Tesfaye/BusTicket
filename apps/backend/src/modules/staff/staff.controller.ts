import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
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
import type { PaginationMeta } from '../../common/dto/pagination-query.dto';
import {
  CreateStaffDto,
  ListStaffQueryDto,
  UpdateStaffDto,
  type StaffAccountDto,
} from './dto/staff.dto';
import { StaffService } from './staff.service';

@ApiTags('4. Staff Management')
@ApiBearerAuth('BearerAuth')
@Roles('OPERATOR_MANAGER')
@TenantScoped()
@Controller('operator/staff')
export class StaffController {
  constructor(private readonly staffService: StaffService) {}

  /**
   * Creates an Operator Staff account bound strictly to the manager's operatorId (FR-015).
   */
  @Post()
  @RequireApprovedOperator()
  @ApiOperation({
    summary: 'Create Operator Staff account bound to own operator',
  })
  @ApiCreatedResponse({ description: 'Staff account created.' })
  async createStaff(
    @TenantOperatorId() operatorId: string,
    @CurrentUser() manager: AuthenticatedUser,
    @Body() dto: CreateStaffDto,
    @Req() req: Request,
  ): Promise<StaffAccountDto> {
    return this.staffService.createStaff(operatorId, manager.sub, dto, req.ip);
  }

  /**
   * Lists Operator Staff accounts belonging to the manager's operator (FR-016).
   */
  @Get()
  @ApiOperation({ summary: 'List Operator Staff belonging to own operator' })
  @ApiOkResponse({ description: 'Paginated staff list.' })
  async listStaff(
    @TenantOperatorId() operatorId: string,
    @Query() query: ListStaffQueryDto,
  ): Promise<{ data: StaffAccountDto[]; pagination: PaginationMeta }> {
    return this.staffService.listStaff(operatorId, query);
  }

  /**
   * Updates or deactivates/reactivates Operator Staff; deactivation revokes tokens immediately (FR-018).
   */
  @Patch(':staffId')
  @ApiOperation({
    summary: 'Update or deactivate/reactivate Operator Staff account',
  })
  @ApiOkResponse({ description: 'Updated staff account.' })
  async updateStaff(
    @TenantOperatorId() operatorId: string,
    @CurrentUser() manager: AuthenticatedUser,
    @Param('staffId', new ParseUUIDPipe()) staffId: string,
    @Body() dto: UpdateStaffDto,
    @Req() req: Request,
  ): Promise<StaffAccountDto> {
    return this.staffService.updateStaff(
      operatorId,
      manager.sub,
      staffId,
      dto,
      req.ip,
    );
  }
}
