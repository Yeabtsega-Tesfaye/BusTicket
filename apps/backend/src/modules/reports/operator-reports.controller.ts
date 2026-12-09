import { Controller, Get, Query, Res, StreamableFile } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import {
  Roles,
  TenantOperatorId,
  TenantScoped,
} from '../../common/decorators/auth.decorators';
import {
  ExportReportQueryDto,
  OperatorReportSummaryQueryDto,
  type FinancialReportSummaryDto,
} from './dto/reports.dto';
import { ReportsService } from './reports.service';

@ApiTags('21. Reporting')
@ApiBearerAuth('BearerAuth')
@Roles('OPERATOR_MANAGER')
@TenantScoped()
@Controller('operator/reports')
export class OperatorReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  /**
   * Returns transaction-backed bookings, occupancy, and ETB revenue metrics for the operator (`FR-091`, `BR-071`).
   */
  @Get('summary')
  @ApiOperation({
    summary:
      'Generate tenant-scoped booking, occupancy, and gross/refunded/net ETB revenue report (FR-091, FR-094)',
  })
  @ApiOkResponse({
    description: 'Operator financial and operational summary.',
  })
  async getSummary(
    @TenantOperatorId() operatorId: string,
    @Query() query: OperatorReportSummaryQueryDto,
  ): Promise<FinancialReportSummaryDto> {
    return this.reportsService.getOperatorSummary(operatorId, query);
  }

  /**
   * Streams downloadable CSV or PDF exports for operator revenue summaries or trip manifests (`FR-035`, `FR-092`).
   */
  @Get('export')
  @ApiOperation({
    summary:
      'Export operator summary report or trip passenger manifest as CSV or PDF (FR-035, FR-092)',
  })
  @ApiOkResponse({ description: 'Downloadable CSV or PDF file stream.' })
  async exportReport(
    @TenantOperatorId() operatorId: string,
    @Query() query: ExportReportQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const exported = await this.reportsService.exportOperatorReport(
      operatorId,
      query,
    );
    res.setHeader('Content-Type', exported.contentType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${exported.filename}"`,
    );
    return new StreamableFile(exported.buffer);
  }
}
