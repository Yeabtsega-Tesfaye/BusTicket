import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import type { Selectable } from 'kysely';
import type {
  OperatorsTable,
  OperatorStatus,
} from '../../../database/database.types';
import { ETHIOPIAN_CONTACT_PHONE_REGEX } from '../../auth/utils/identifier.util';

export class RegisterOperatorDto {
  @ApiProperty({ example: 'Selam Bus Line Share Company', maxLength: 150 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  legalName!: string;

  @ApiProperty({ example: 'ET-MOT-2026-0142', maxLength: 80 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  licenseNumber!: string;

  @ApiProperty({ example: 'info@selambus.et' })
  @IsEmail()
  @MaxLength(255)
  contactEmail!: string;

  @ApiProperty({ example: '+251115512345' })
  @IsString()
  @Matches(ETHIOPIAN_CONTACT_PHONE_REGEX, {
    message:
      'contactPhone must be a valid Ethiopian phone number (+251 or 0).',
  })
  contactPhone!: string;

  @ApiPropertyOptional({ example: 'Meskel Square, Addis Ababa' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  headquartersAddress?: string;

  @ApiProperty({ example: 'Dawit Tadesse', maxLength: 120 })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  managerFullName!: string;

  @ApiProperty({ example: 'manager@selambus.et' })
  @IsEmail()
  @MaxLength(255)
  managerEmail!: string;

  @ApiProperty({ minLength: 8, maxLength: 72, format: 'password' })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  managerPassword!: string;
}

export class UpdateOperatorProfileDto {
  @ApiPropertyOptional({ example: 'support@selambus.et' })
  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  contactEmail?: string;

  @ApiPropertyOptional({ example: '+251911223344' })
  @IsOptional()
  @IsString()
  @Matches(ETHIOPIAN_CONTACT_PHONE_REGEX, {
    message:
      'contactPhone must be a valid Ethiopian phone number (+251 or 0).',
  })
  contactPhone?: string;

  @ApiPropertyOptional({ example: 'Bole Sub-City, Addis Ababa' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  headquartersAddress?: string;
}

export interface OperatorProfileDto {
  id: string;
  legalName: string;
  licenseNumber: string;
  contactEmail: string;
  contactPhone: string;
  headquartersAddress: string | null;
  status: OperatorStatus;
  createdAtUtc: string;
}

/**
 * Maps an operators table row to the OpenAPI OperatorProfile schema.
 */
export function toOperatorProfileDto(
  row: Selectable<OperatorsTable>,
): OperatorProfileDto {
  return {
    id: row.id,
    legalName: row.legal_name,
    licenseNumber: row.license_number,
    contactEmail: row.contact_email,
    contactPhone: row.contact_phone,
    headquartersAddress: row.headquarters_address,
    status: row.status,
    createdAtUtc: row.created_at_utc.toISOString(),
  };
}
