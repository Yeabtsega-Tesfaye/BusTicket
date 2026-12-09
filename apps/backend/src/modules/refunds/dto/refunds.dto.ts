import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import type { RefundRecordDto } from '../utils/refund.mapper';

export class CancelBookingDto {
  @ApiPropertyOptional({ maxLength: 300, example: 'Change of travel plans' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class CompleteManualRefundDto {
  @ApiProperty({ minLength: 3, maxLength: 120, example: 'CHAPA-MAN-20261209' })
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  disbursementReference!: string;

  @ApiPropertyOptional({
    maxLength: 500,
    example: 'Disbursed via Telebirr bank settlement',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export interface CancelBookingResponseDto {
  bookingId: string;
  bookingStatus: 'CANCELLED';
  refund: RefundRecordDto | null;
}
