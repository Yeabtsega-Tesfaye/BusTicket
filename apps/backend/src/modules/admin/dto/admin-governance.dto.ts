import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import type {
  BookingStatus,
  LanguageCode,
  PaymentStatus,
  UserStatus,
} from '../../../database/database.types';
import type { RefundRecordDto } from '../../refunds/utils/refund.mapper';

export class ListAdminPassengersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'Case-insensitive substring match against name, email, or phone',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  query?: string;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'SUSPENDED'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'SUSPENDED'])
  status?: 'ACTIVE' | 'SUSPENDED';
}

export class UpdatePassengerStatusDto {
  @ApiProperty({ enum: ['ACTIVE', 'SUSPENDED'] })
  @IsIn(['ACTIVE', 'SUSPENDED'])
  status!: 'ACTIVE' | 'SUSPENDED';

  @ApiProperty({ minLength: 5, maxLength: 500 })
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  reason!: string;
}

export class ListAdminTransactionsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: [
      'PENDING',
      'SUCCESSFUL',
      'FAILED',
      'RECONCILIATION_REQUIRED',
      'PARTIALLY_REFUNDED',
      'REFUNDED',
    ],
  })
  @IsOptional()
  @IsIn([
    'PENDING',
    'SUCCESSFUL',
    'FAILED',
    'RECONCILIATION_REQUIRED',
    'PARTIALLY_REFUNDED',
    'REFUNDED',
  ])
  status?: PaymentStatus;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  operatorId?: string;
}

export interface AdminDashboardOverviewDto {
  pendingOperatorApprovals: number;
  activeOperators: number;
  todayPublishedTrips: number;
  reconciliationRequiredCount: number;
  openSyncConflictsCount: number;
}

export interface AdminPassengerProfileDto {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  preferredLanguage: LanguageCode;
  status: UserStatus;
  pushEnabled: boolean;
  emailNotificationsEnabled: boolean;
}

export interface AdminTransactionRecordDto {
  paymentId: string;
  txRef: string;
  bookingId: string;
  operatorId: string;
  paymentStatus: PaymentStatus;
  bookingStatus: BookingStatus;
  amountEtb: number;
  currency: 'ETB';
  verifiedAtUtc: string | null;
  createdAtUtc: string;
  refunds: RefundRecordDto[];
}

export interface AdminUserAccountDto {
  id: string;
  operatorId: string | null;
  fullName: string;
  email: string | null;
  phone: string | null;
  status: 'ACTIVE' | 'INACTIVE';
}
