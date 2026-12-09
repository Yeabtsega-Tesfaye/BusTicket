import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsUUID,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import type { LocationDto } from '../../locations/dto/locations.dto';

export class CreateDirectRouteDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  originLocationId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  destinationLocationId!: string;

  @ApiProperty({ minimum: 30, example: 540 })
  @Type(() => Number)
  @IsInt()
  @Min(30)
  estimatedDurationMinutes!: number;

  @ApiProperty({ minimum: 10, example: 565 })
  @Type(() => Number)
  @IsNumber()
  @Min(10)
  distanceKm!: number;
}

export class UpdateDirectRouteDto {
  @ApiPropertyOptional({ minimum: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(30)
  estimatedDurationMinutes?: number;

  @ApiPropertyOptional({ minimum: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(10)
  distanceKm?: number;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'INACTIVE'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'INACTIVE'])
  status?: 'ACTIVE' | 'INACTIVE';
}

export class ListRoutesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ['ACTIVE', 'INACTIVE'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'INACTIVE'])
  status?: 'ACTIVE' | 'INACTIVE';
}

export interface DirectRouteDto {
  id: string;
  operatorId: string;
  origin: LocationDto;
  destination: LocationDto;
  estimatedDurationMinutes: number;
  distanceKm: number | null;
  status: 'ACTIVE' | 'INACTIVE';
}
