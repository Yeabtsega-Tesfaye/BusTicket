import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import type { LanguageCode } from '../../../database/database.types';
import { ETHIOPIAN_PHONE_REGEX } from '../../auth/utils/identifier.util';

export class UpdatePassengerProfileDto {
  @ApiPropertyOptional({ minLength: 2, maxLength: 120 })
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

  @ApiPropertyOptional({ enum: ['en', 'am'] })
  @IsOptional()
  @IsIn(['en', 'am'])
  preferredLanguage?: LanguageCode;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  pushEnabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  emailNotificationsEnabled?: boolean;

  @ApiPropertyOptional({ maxLength: 512 })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  fcmDeviceToken?: string;
}

export interface PassengerProfileDto {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  preferredLanguage: LanguageCode;
  pushEnabled: boolean;
  emailNotificationsEnabled: boolean;
}
