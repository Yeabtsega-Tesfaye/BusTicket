import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import type { Selectable } from 'kysely';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import type {
  BusesTable,
  BusSeatTemplatesTable,
  BusStatus,
  SeatCellType,
  SeatPositionType,
} from '../../../database/database.types';

export type BusClassType = 'STANDARD' | 'VIP' | 'EXECUTIVE';

export class CreateBusDto {
  @ApiProperty({ example: 'ET-3-A48291', maxLength: 30 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  plateNumber!: string;

  @ApiProperty({ example: 'Yutong ZK6122H9', maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  model!: string;

  @ApiProperty({ enum: ['STANDARD', 'VIP', 'EXECUTIVE'] })
  @IsIn(['STANDARD', 'VIP', 'EXECUTIVE'])
  busClass!: BusClassType;

  @ApiProperty({ minimum: 10, maximum: 80 })
  @Type(() => Number)
  @IsInt()
  @Min(10)
  @Max(80)
  seatCapacity!: number;
}

export class UpdateBusDto {
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  model?: string;

  @ApiPropertyOptional({ enum: ['STANDARD', 'VIP', 'EXECUTIVE'] })
  @IsOptional()
  @IsIn(['STANDARD', 'VIP', 'EXECUTIVE'])
  busClass?: BusClassType;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'MAINTENANCE', 'INACTIVE'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'MAINTENANCE', 'INACTIVE'])
  status?: BusStatus;
}

export class ListBusesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ['ACTIVE', 'MAINTENANCE', 'INACTIVE'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'MAINTENANCE', 'INACTIVE'])
  status?: BusStatus;
}

export class SeatTemplateCellDto {
  @ApiProperty({ minimum: 1, maximum: 25 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(25)
  rowNumber!: number;

  @ApiProperty({ minimum: 1, maximum: 6 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(6)
  columnNumber!: number;

  @ApiProperty({ enum: ['SEAT', 'AISLE', 'DRIVER', 'DOOR', 'EMPTY'] })
  @IsIn(['SEAT', 'AISLE', 'DRIVER', 'DOOR', 'EMPTY'])
  cellType!: SeatCellType;

  @ApiPropertyOptional({ example: '2A', nullable: true, maxLength: 10 })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  seatLabel?: string | null;

  @ApiPropertyOptional({
    enum: ['WINDOW', 'AISLE', 'MIDDLE'],
    nullable: true,
  })
  @IsOptional()
  @IsIn(['WINDOW', 'AISLE', 'MIDDLE'])
  positionType?: SeatPositionType | null;
}

export class SeatLayoutDto {
  @ApiProperty({ minimum: 1, maximum: 25 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(25)
  rows!: number;

  @ApiProperty({ minimum: 3, maximum: 6 })
  @Type(() => Number)
  @IsInt()
  @Min(3)
  @Max(6)
  columns!: number;

  @ApiProperty({ type: [SeatTemplateCellDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SeatTemplateCellDto)
  cells!: SeatTemplateCellDto[];
}

export interface BusDto {
  id: string;
  operatorId: string;
  plateNumber: string;
  model: string;
  busClass: string;
  seatCapacity: number;
  status: BusStatus;
  seatLayoutConfigured: boolean;
}

export interface SeatLayoutResponseDto {
  rows: number;
  columns: number;
  cells: Array<{
    rowNumber: number;
    columnNumber: number;
    cellType: SeatCellType;
    seatLabel: string | null;
    positionType: SeatPositionType | null;
  }>;
}

/**
 * Maps a PostgreSQL buses row to the OpenAPI Bus schema.
 */
export function toBusDto(row: Selectable<BusesTable>): BusDto {
  return {
    id: row.id,
    operatorId: row.operator_id,
    plateNumber: row.plate_number,
    model: row.model,
    busClass: row.bus_class,
    seatCapacity: row.total_capacity,
    status: row.status,
    seatLayoutConfigured:
      row.grid_rows !== null && row.grid_columns !== null,
  };
}

/**
 * Maps bus grid dimensions and template cells to the OpenAPI SeatLayoutRequest schema.
 */
export function toSeatLayoutResponseDto(
  rows: number,
  columns: number,
  cells: Array<Selectable<BusSeatTemplatesTable>>,
): SeatLayoutResponseDto {
  return {
    rows,
    columns,
    cells: cells.map((cell) => ({
      rowNumber: cell.row_number,
      columnNumber: cell.col_number,
      cellType: cell.cell_type,
      seatLabel: cell.seat_label,
      positionType: cell.position_type,
    })),
  };
}
