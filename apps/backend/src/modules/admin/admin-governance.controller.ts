import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import {
  CurrentUser,
  Roles,
  type AuthenticatedUser,
} from '../../common/decorators/auth.decorators';
import type { PaginationMeta } from '../../common/dto/pagination-query.dto';
import { AdminGovernanceService } from './admin-governance.service';
import {
  ListAdminPassengersQueryDto,
  ListAdminTransactionsQueryDto,
  UpdatePassengerStatusDto,
  type AdminDashboardOverviewDto,
  type AdminPassengerProfileDto,
  type AdminTransactionRecordDto,
} from './dto/admin-governance.dto';

@ApiTags('22. Administration')
@ApiBearerAuth('BearerAuth')
@Roles('SYSTEM_ADMIN')
@Controller('admin')
export class AdminGovernanceController {
  constructor(
    private readonly adminGovernanceService: AdminGovernanceService,
  ) {}

  /**
   * Returns platform KPI counts (`FR-095`).
   */
  @Get('dashboard/overview')
  @ApiOperation({
    summary:
      'Platform KPI counts: pending approvals, active operators, daily trips, payment/sync alerts (FR-095)',
  })
  @ApiOkResponse({ description: 'Platform overview metrics.' })
  async getOverview(): Promise<AdminDashboardOverviewDto> {
    return this.adminGovernanceService.getDashboardOverview();
  }

  /**
   * Searches and lists registered passenger accounts (`FR-009`).
   */
  @Get('passengers')
  @ApiOperation({ summary: 'Search and view passenger accounts (FR-009)' })
  @ApiOkResponse({ description: 'Paginated passenger directory.' })
  async listPassengers(
    @Query() query: ListAdminPassengersQueryDto,
  ): Promise<{ data: AdminPassengerProfileDto[]; pagination: PaginationMeta }> {
    return this.adminGovernanceService.listPassengers(query);
  }

  /**
   * Suspends or reactivates a passenger account (`FR-009`, `FR-099`).
   */
  @Patch('passengers/:passengerId/status')
  @ApiOperation({
    summary:
      'Suspend or reactivate a Passenger account + audit log (FR-009, FR-099)',
  })
  @ApiOkResponse({ description: 'Passenger status updated.' })
  async updatePassengerStatus(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('passengerId', new ParseUUIDPipe()) passengerId: string,
    @Body() dto: UpdatePassengerStatusDto,
    @Req() req: Request,
  ): Promise<AdminPassengerProfileDto> {
    return this.adminGovernanceService.updatePassengerStatus(
      admin.sub,
      passengerId,
      dto,
      req.ip,
    );
  }

  /**
   * Inspects cross-operator payments and linked refunds including RECONCILIATION_REQUIRED items (`FR-096`).
   */
  @Get('transactions')
  @ApiOperation({
    summary:
      'Inspect cross-operator payment and refund records including RECONCILIATION_REQUIRED items (FR-096)',
  })
  @ApiOkResponse({ description: 'Paginated transaction monitor.' })
  async listTransactions(
    @Query() query: ListAdminTransactionsQueryDto,
  ): Promise<{
    data: AdminTransactionRecordDto[];
    pagination: PaginationMeta;
  }> {
    return this.adminGovernanceService.listTransactions(query);
  }
}
