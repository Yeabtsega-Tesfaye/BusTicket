import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID, Matches } from 'class-validator';

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export class OperatorReportSummaryQueryDto {
  @ApiProperty({ example: '2026-12-01' })
  @Matches(DATE_ONLY_REGEX, {
    message: 'fromDate must use YYYY-MM-DD format.',
  })
  fromDate!: string;

  @ApiProperty({ example: '2026-12-31' })
  @Matches(DATE_ONLY_REGEX, {
    message: 'toDate must use YYYY-MM-DD format.',
  })
  toDate!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  routeId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  tripId?: string;
}

export class AdminPlatformReportQueryDto {
  @ApiProperty({ example: '2026-12-01' })
  @Matches(DATE_ONLY_REGEX, {
    message: 'fromDate must use YYYY-MM-DD format.',
  })
  fromDate!: string;

  @ApiProperty({ example: '2026-12-31' })
  @Matches(DATE_ONLY_REGEX, {
    message: 'toDate must use YYYY-MM-DD format.',
  })
  toDate!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  operatorId?: string;
}

export class ExportReportQueryDto {
  @ApiProperty({ enum: ['REVENUE_SUMMARY', 'TRIP_MANIFEST'] })
  @IsIn(['REVENUE_SUMMARY', 'TRIP_MANIFEST'])
  reportType!: 'REVENUE_SUMMARY' | 'TRIP_MANIFEST';

  @ApiProperty({ enum: ['csv', 'pdf'] })
  @IsIn(['csv', 'pdf'])
  format!: 'csv' | 'pdf';

  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @Matches(DATE_ONLY_REGEX, {
    message: 'fromDate must use YYYY-MM-DD format.',
  })
  fromDate?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @Matches(DATE_ONLY_REGEX, {
    message: 'toDate must use YYYY-MM-DD format.',
  })
  toDate?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  tripId?: string;
}

export interface FinancialReportSummaryDto {
  fromDate: string;
  toDate: string;
  totalBookings: number;
  confirmedBookings: number;
  cancelledBookings: number;
  averageOccupancyPercent: number;
  grossRevenueEtb: number;
  completedRefundsEtb: number;
  netRevenueEtb: number;
}
