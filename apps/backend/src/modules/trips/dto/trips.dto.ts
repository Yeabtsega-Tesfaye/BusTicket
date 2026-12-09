import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import type {
  BookingStatus,
  SeatCellType,
  SeatPositionType,
  SeatStatus,
  TicketStatus,
  TripStatus,
} from '../../../database/database.types';
import type { BusClassType } from '../../buses/dto/buses.dto';
import type { LocationDto } from '../../locations/dto/locations.dto';

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const TRIP_STATUSES: readonly TripStatus[] = [
  'DRAFT',
  'PUBLISHED',
  'DEPARTED',
  'COMPLETED',
  'CANCELLED',
];

const BUS_CLASSES: readonly BusClassType[] = ['STANDARD', 'VIP', 'EXECUTIVE'];

export class CreateTripDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  routeId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  busId!: string;

  @ApiProperty({ example: '2026-08-15T03:00:00Z' })
  @IsDateString()
  departureTimeUtc!: string;

  @ApiPropertyOptional({ example: '2026-08-15T12:30:00Z' })
  @IsOptional()
  @IsDateString()
  estimatedArrivalTimeUtc?: string;

  @ApiProperty({ example: 950.0, minimum: 1 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  baseFareEtb!: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  publishImmediately?: boolean;
}

export class UpdateTripDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  busId?: string;

  @ApiPropertyOptional({ example: '2026-08-15T04:00:00Z' })
  @IsOptional()
  @IsDateString()
  departureTimeUtc?: string;

  @ApiPropertyOptional({ example: '2026-08-15T13:30:00Z' })
  @IsOptional()
  @IsDateString()
  estimatedArrivalTimeUtc?: string;

  @ApiPropertyOptional({ example: 1050.0, minimum: 1 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  baseFareEtb?: number;
}

export class CancelTripDto {
  @ApiProperty({ minLength: 5, maxLength: 500 })
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  reason!: string;
}

export class ListOperatorTripsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: TRIP_STATUSES })
  @IsOptional()
  @IsIn(TRIP_STATUSES)
  status?: TripStatus;

  @ApiPropertyOptional({ example: '2026-08-15' })
  @IsOptional()
  @Matches(DATE_ONLY_REGEX, { message: 'fromDate must use YYYY-MM-DD format.' })
  fromDate?: string;

  @ApiPropertyOptional({ example: '2026-08-20' })
  @IsOptional()
  @Matches(DATE_ONLY_REGEX, { message: 'toDate must use YYYY-MM-DD format.' })
  toDate?: string;
}

export type TripSearchSortBy = 'departure_time_asc' | 'fare_asc' | 'fare_desc';

export class SearchTripsQueryDto extends PaginationQueryDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  originLocationId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  destinationLocationId!: string;

  @ApiProperty({ example: '2026-08-15' })
  @Matches(DATE_ONLY_REGEX, {
    message: 'travelDate must use YYYY-MM-DD format (EAT).',
  })
  travelDate!: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 5, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  passengers?: number = 1;

  @ApiPropertyOptional({ enum: BUS_CLASSES })
  @IsOptional()
  @IsIn(BUS_CLASSES)
  busClass?: BusClassType;

  @ApiPropertyOptional({
    enum: ['departure_time_asc', 'fare_asc', 'fare_desc'],
    default: 'departure_time_asc',
  })
  @IsOptional()
  @IsIn(['departure_time_asc', 'fare_asc', 'fare_desc'])
  sortBy?: TripSearchSortBy = 'departure_time_asc';
}

export interface TripSummaryDto {
  id: string;
  operator: {
    id: string;
    legalName: string;
  };
  origin: LocationDto;
  destination: LocationDto;
  bus: {
    id: string;
    plateNumber: string;
    model: string;
    busClass: string;
    totalCapacity: number;
  };
  departureTimeUtc: string;
  departureTimeEat: string;
  estimatedArrivalTimeUtc: string;
  baseFareEtb: number;
  status: TripStatus;
  totalSeats: number;
  availableSeats: number;
}

export interface TripSeatCellDto {
  seatLabel: string | null;
  rowNumber: number;
  columnNumber: number;
  cellType: SeatCellType;
  positionType: SeatPositionType | null;
  state: SeatStatus | null;
  accessibilityLabelEn: string;
  accessibilityLabelAm: string;
}

export interface TripSeatAvailabilityResponseDto {
  tripId: string;
  bus: {
    id: string;
    busClass: string;
    layoutRows: number;
    layoutColumns: number;
  };
  seats: TripSeatCellDto[];
}

export interface TripManifestPassengerDto {
  bookingId: string;
  bookingReference: string;
  bookingStatus: BookingStatus;
  contactName: string;
  contactPhone: string | null;
  passengerName: string;
  passengerPhone: string;
  seatLabel: string;
  ticketId: string | null;
  ticketCode: string | null;
  ticketStatus: TicketStatus | null;
}

export interface TripManifestResponseDto {
  tripId: string;
  status: TripStatus;
  departureTimeUtc: string;
  departureTimeEat: string;
  route: {
    origin: LocationDto;
    destination: LocationDto;
  };
  bus: {
    id: string;
    plateNumber: string;
    model: string;
    busClass: string;
  };
  passengers: TripManifestPassengerDto[];
  summary: {
    totalSeats: number;
    confirmedPassengers: number;
    usedTickets: number;
    pendingTickets: number;
  };
}
