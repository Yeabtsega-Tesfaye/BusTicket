import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import type { Selectable } from 'kysely';
import type { LocationsTable } from '../../../database/database.types';

export class ListLocationsQueryDto {
  @ApiPropertyOptional({
    description: 'Optional prefix or substring match in English or Amharic.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;
}

export class ListAdminLocationsQueryDto extends ListLocationsQueryDto {
  @ApiPropertyOptional({ enum: ['ACTIVE', 'INACTIVE'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'INACTIVE'])
  status?: 'ACTIVE' | 'INACTIVE';
}

export class CreateLocationDto {
  @ApiProperty({ example: 'Addis Ababa', maxLength: 120 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  nameEn!: string;

  @ApiProperty({ example: 'አዲስ አበባ', maxLength: 120 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  nameAm!: string;

  @ApiProperty({ example: 'Addis Ababa', maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  region!: string;

  @ApiProperty({ example: 'Lamberet Bus Terminal', maxLength: 150 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  terminalNameEn!: string;

  @ApiProperty({ example: 'ላምበረት መናኸሪያ', maxLength: 150 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  terminalNameAm!: string;
}

export class UpdateLocationDto {
  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  nameEn?: string;

  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  nameAm?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  region?: string;

  @ApiPropertyOptional({ maxLength: 150 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  terminalNameEn?: string;

  @ApiPropertyOptional({ maxLength: 150 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  terminalNameAm?: string;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'INACTIVE'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'INACTIVE'])
  status?: 'ACTIVE' | 'INACTIVE';
}

export interface LocationDto {
  id: string;
  nameEn: string;
  nameAm: string;
  region: string;
  terminalNameEn: string;
  terminalNameAm: string;
  status: 'ACTIVE' | 'INACTIVE';
}

/**
 * Maps a PostgreSQL locations row to the OpenAPI Location schema.
 */
export function toLocationDto(row: Selectable<LocationsTable>): LocationDto {
  return {
    id: row.id,
    nameEn: row.name_en,
    nameAm: row.name_am,
    region: row.region,
    terminalNameEn: row.terminal_name_en,
    terminalNameAm: row.terminal_name_am,
    status: row.is_active ? 'ACTIVE' : 'INACTIVE',
  };
}
