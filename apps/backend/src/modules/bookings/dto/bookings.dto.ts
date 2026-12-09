import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import type {
  BookingStatus,
  PaymentStatus,
  TicketStatus,
} from '../../../database/database.types';
import { ETHIOPIAN_PHONE_REGEX } from '../../auth/utils/identifier.util';
import type { TripSummaryDto } from '../../trips/dto/trips.dto';

const BOOKING_STATUSES: readonly BookingStatus[] = [
  'PENDING_PAYMENT',
  'CONFIRMED',
  'EXPIRED',
  'CANCELLED',
  'COMPLETED',
];

export class TravelerInputDto {
  @ApiProperty({ example: '2A', maxLength: 10 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(10)
  seatLabel!: string;

  @ApiProperty({ example: 'Abebe Kebede', minLength: 2, maxLength: 120 })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @ApiProperty({ example: '+251911223344' })
  @IsString()
  @Matches(ETHIOPIAN_PHONE_REGEX, {
    message: 'phone must be a valid Ethiopian mobile number (+251 or 0).',
  })
  phone!: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  idReference?: string | null;
}

export class CreateBookingDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  holdId!: string;

  @ApiProperty({
    type: [TravelerInputDto],
    minItems: 1,
    maxItems: 5,
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => TravelerInputDto)
  travelers!: TravelerInputDto[];
}

export class ListMyBookingsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: BOOKING_STATUSES })
  @IsOptional()
  @IsIn(BOOKING_STATUSES)
  status?: BookingStatus;
}

export interface BookingTravelerDetailDto {
  seatLabel: string;
  fullName: string;
  phone: string;
  idReference: string | null;
  ticketId: string | null;
  ticketStatus: TicketStatus | null;
}

export interface BookingDetailDto {
  id: string;
  bookingReference: string;
  trip: TripSummaryDto;
  bookingStatus: BookingStatus;
  latestPaymentStatus: PaymentStatus | null;
  unitFareEtb: number;
  seatCount: number;
  totalAmountEtb: number;
  currency: 'ETB';
  holdExpiresAtUtc: string | null;
  travelers: BookingTravelerDetailDto[];
  createdAtUtc: string;
}
