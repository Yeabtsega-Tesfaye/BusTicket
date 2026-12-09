import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '../../common/decorators/auth.decorators';
import {
  AdminPlatformReportQueryDto,
  type FinancialReportSummaryDto,
} from './dto/reports.dto';
import { ReportsService } from './reports.service';

@ApiTags('21. Reporting')
@ApiBearerAuth('BearerAuth')
@Roles('SYSTEM_ADMIN')
@Controller('admin/reports')
export class AdminReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  /**
   * Aggregates platform-wide bookings, occupancy, and ETB revenue across operators (`FR-093`, `FR-094`).
   */
  @Get('platform')
  @ApiOperation({
    summary:
      'Generate platform-wide aggregated bookings, volume, and refund metrics across operators (FR-093, FR-094)',
  })
  @ApiOkResponse({ description: 'Platform-wide financial report.' })
  async getPlatformReport(
    @Query() query: AdminPlatformReportQueryDto,
  ): Promise<FinancialReportSummaryDto> {
    return this.reportsService.getPlatformReport(query);
  }
}
