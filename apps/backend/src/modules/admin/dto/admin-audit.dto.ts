import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import type { UserRole } from '../../../database/database.types';

export class ListAuditLogsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: '2026-12-01T00:00:00Z' })
  @IsOptional()
  @IsISO8601()
  fromDate?: string;

  @ApiPropertyOptional({ example: '2026-12-31T23:59:59Z' })
  @IsOptional()
  @IsISO8601()
  toDate?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  actorId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  operatorId?: string;

  @ApiPropertyOptional({ example: 'OPERATOR_APPROVED', maxLength: 60 })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  actionType?: string;
}

export interface AuditLogEntryDto {
  id: string;
  actorId: string | null;
  actorRole: UserRole | null;
  operatorId: string | null;
  actionType: string;
  targetEntityType: string;
  targetEntityId: string | null;
  ipAddress: string | null;
  metadata: Record<string, unknown>;
  timestampUtc: string;
}
