import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import type { Selectable } from 'kysely';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import type { UsersTable } from '../../../database/database.types';
import { ETHIOPIAN_PHONE_REGEX } from '../../auth/utils/identifier.util';

export class CreateStaffDto {
  @ApiProperty({ example: 'Tadesse Alemu', maxLength: 120 })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @ApiProperty({ example: 'verifier@selambus.et' })
  @IsEmail()
  @MaxLength(255)
  email!: string;

  @ApiProperty({ example: '+251911223344' })
  @IsString()
  @Matches(ETHIOPIAN_PHONE_REGEX, {
    message: 'phone must be a valid Ethiopian mobile number (+251 or 0).',
  })
  phone!: string;

  @ApiProperty({ minLength: 8, maxLength: 72, format: 'password' })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password!: string;
}

export class UpdateStaffDto {
  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName?: string;

  @ApiPropertyOptional({ example: '+251911223344' })
  @IsOptional()
  @IsString()
  @Matches(ETHIOPIAN_PHONE_REGEX, {
    message: 'phone must be a valid Ethiopian mobile number (+251 or 0).',
  })
  phone?: string;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'INACTIVE'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'INACTIVE'])
  status?: 'ACTIVE' | 'INACTIVE';
}

export class ListStaffQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ['ACTIVE', 'INACTIVE'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'INACTIVE'])
  status?: 'ACTIVE' | 'INACTIVE';
}

export interface StaffAccountDto {
  id: string;
  operatorId: string;
  fullName: string;
  email: string;
  phone: string;
  status: 'ACTIVE' | 'INACTIVE';
}

/**
 * Maps an OPERATOR_STAFF users row to the OpenAPI StaffAccount schema.
 */
export function toStaffAccountDto(row: Selectable<UsersTable>): StaffAccountDto {
  return {
    id: row.id,
    operatorId: row.operator_id ?? '',
    fullName: row.full_name,
    email: row.email ?? '',
    phone: row.phone_number ?? '',
    status: row.status === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE',
  };
}
