import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsNotEmpty,
  IsString,
  MaxLength,
} from 'class-validator';
import type { Selectable } from 'kysely';
import type {
  SeatHoldStatus,
  SeatHoldsTable,
} from '../../../database/database.types';

export class CreateSeatHoldDto {
  @ApiProperty({
    type: [String],
    minItems: 1,
    maxItems: 5,
    example: ['2A', '2B'],
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(5)
  @ArrayUnique()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(10, { each: true })
  seatLabels!: string[];
}

export interface SeatHoldResponseDto {
  holdId: string;
  tripId: string;
  seatLabels: string[];
  status: SeatHoldStatus;
  expiresAtUtc: string;
  remainingSeconds: number;
}

export function toSeatHoldResponseDto(
  row: Selectable<SeatHoldsTable>,
  now: Date = new Date(),
): SeatHoldResponseDto {
  const isOverdueActive =
    row.status === 'ACTIVE' && row.expires_at_utc.getTime() <= now.getTime();
  const effectiveStatus: SeatHoldStatus = isOverdueActive
    ? 'EXPIRED'
    : row.status;
  const remainingSeconds =
    effectiveStatus === 'ACTIVE'
      ? Math.max(
          0,
          Math.floor((row.expires_at_utc.getTime() - now.getTime()) / 1000),
        )
      : 0;

  return {
    holdId: row.id,
    tripId: row.trip_id,
    seatLabels: [...row.seat_labels],
    status: effectiveStatus,
    expiresAtUtc: row.expires_at_utc.toISOString(),
    remainingSeconds,
  };
}
