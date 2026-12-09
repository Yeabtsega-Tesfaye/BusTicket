import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import type {
  ConflictType,
  TicketStatus,
} from '../../../database/database.types';

export type VerifyTicketOutcome =
  | 'VALID'
  | 'ALREADY_USED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'WRONG_TRIP'
  | 'WRONG_OPERATOR'
  | 'INVALID_SIGNATURE'
  | 'NOT_FOUND';

export type OfflineLocalOutcome =
  | 'VALID_OFFLINE'
  | 'ALREADY_SCANNED_LOCALLY'
  | 'CANCELLED_AT_SYNC'
  | 'WRONG_TRIP'
  | 'INVALID_SIGNATURE'
  | 'UNSYNCHRONIZED_TICKET';

const OFFLINE_LOCAL_OUTCOMES: readonly OfflineLocalOutcome[] = [
  'VALID_OFFLINE',
  'ALREADY_SCANNED_LOCALLY',
  'CANCELLED_AT_SYNC',
  'WRONG_TRIP',
  'INVALID_SIGNATURE',
  'UNSYNCHRONIZED_TICKET',
];

export type OfflineBatchSyncItemStatus =
  | 'SYNCED'
  | 'DUPLICATE_CONFLICT'
  | 'CANCELLED_CONFLICT'
  | 'REJECTED'
  | 'RESOLVED';

export type ConflictResolutionOutcome =
  | 'ACCEPTED_OPERATIONAL_ERROR'
  | 'FLAGGED_UNAUTHORIZED_BOARDING'
  | 'CONFIRMED_CANCELLED_BOARDING';

const CONFLICT_RESOLUTION_OUTCOMES: readonly ConflictResolutionOutcome[] = [
  'ACCEPTED_OPERATIONAL_ERROR',
  'FLAGGED_UNAUTHORIZED_BOARDING',
  'CONFIRMED_CANCELLED_BOARDING',
];

export class VerifyTicketDto {
  @ApiPropertyOptional({ description: 'Signed compact Ed25519 QR payload.' })
  @IsOptional()
  @IsString()
  qrPayload?: string;

  @ApiPropertyOptional({
    example: 'TKT-261209-8A4C91',
    maxLength: 64,
    description: 'Human-readable Ticket ID fallback.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  ticketId?: string;
}

export interface VerifyTicketResponseDto {
  valid: boolean;
  code: VerifyTicketOutcome;
  ticketId: string | null;
  travelerName: string | null;
  seatLabel: string | null;
  verifiedAtUtc: string | null;
  originalUsedAtUtc: string | null;
}

export interface OfflineTripPackageTicketDto {
  ticketId: string;
  travelerName: string;
  seatLabel: string;
  status: TicketStatus;
}

export interface OfflineTripPackageDto {
  tripId: string;
  operatorId: string;
  originEn: string;
  destinationEn: string;
  departureTimeUtc: string;
  syncedAtUtc: string;
  purgeAfterUtc: string;
  publicKeyEd25519: string;
  tickets: OfflineTripPackageTicketDto[];
}

export class OfflineSyncLogItemDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  clientLogUuid!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  tripId!: string;

  @ApiProperty({ example: 'TKT-261209-8A4C91', maxLength: 64 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  ticketId!: string;

  @ApiProperty({ enum: OFFLINE_LOCAL_OUTCOMES })
  @IsIn(OFFLINE_LOCAL_OUTCOMES)
  outcome!: OfflineLocalOutcome;

  @ApiProperty({ example: '2026-08-15T05:30:00Z' })
  @IsDateString()
  scannedAtUtc!: string;
}

export class OfflineSyncBatchDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  deviceId!: string;

  @ApiProperty({
    type: [OfflineSyncLogItemDto],
    minItems: 1,
    maxItems: 500,
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => OfflineSyncLogItemDto)
  logs!: OfflineSyncLogItemDto[];
}

export interface OfflineSyncResultItemDto {
  clientLogUuid: string;
  syncStatus: OfflineBatchSyncItemStatus;
  conflictId: string | null;
}

export interface OfflineSyncBatchResponseDto {
  processedCount: number;
  conflictCount: number;
  results: OfflineSyncResultItemDto[];
}

export class ListSyncConflictsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ['OPEN', 'RESOLVED'] })
  @IsOptional()
  @IsIn(['OPEN', 'RESOLVED'])
  status?: 'OPEN' | 'RESOLVED';
}

export class ResolveConflictDto {
  @ApiProperty({ enum: CONFLICT_RESOLUTION_OUTCOMES })
  @IsIn(CONFLICT_RESOLUTION_OUTCOMES)
  resolutionOutcome!: ConflictResolutionOutcome;

  @ApiProperty({ minLength: 5, maxLength: 1000 })
  @IsString()
  @IsNotEmpty()
  @MinLength(5)
  @MaxLength(1000)
  resolutionNote!: string;
}

export interface SyncConflictRecordDto {
  id: string;
  conflictType: ConflictType;
  status: 'OPEN' | 'RESOLVED';
  tripId: string;
  ticketId: string;
  travelerName: string;
  seatLabel: string;
  primaryScan: Record<string, unknown> | null;
  conflictingScan: Record<string, unknown>;
  resolutionOutcome: string | null;
  resolutionNote: string | null;
  resolvedAtUtc: string | null;
}
