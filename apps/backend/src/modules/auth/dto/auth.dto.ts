import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import type { LanguageCode, UserRole } from '../../../database/database.types';
import { ETHIOPIAN_PHONE_REGEX } from '../utils/identifier.util';

export class RegisterPassengerDto {
  @ApiProperty({ example: 'Abebe Kebede', minLength: 2, maxLength: 120 })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @ApiProperty({ example: 'abebe@example.com' })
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

  @ApiPropertyOptional({ enum: ['en', 'am'], default: 'en' })
  @IsOptional()
  @IsIn(['en', 'am'])
  preferredLanguage?: LanguageCode;
}

export class VerifyAccountDto {
  @ApiProperty({ example: 'abebe@example.com' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  identifier!: string;

  @ApiProperty({ example: '482910', minLength: 6, maxLength: 6 })
  @IsString()
  @Length(6, 6)
  code!: string;
}

export class LoginDto {
  @ApiProperty({ example: 'abebe@example.com' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  identifier!: string;

  @ApiProperty({ format: 'password' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(72)
  password!: string;
}

export class RefreshTokenDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  refreshToken!: string;
}

export class ForgotPasswordDto {
  @ApiProperty({ example: 'abebe@example.com' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  identifier!: string;
}

export class ResetPasswordDto {
  @ApiProperty({ example: 'abebe@example.com' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  identifier!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  token!: string;

  @ApiProperty({ minLength: 8, maxLength: 72, format: 'password' })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  newPassword!: string;
}

export class ChangePasswordDto {
  @ApiProperty({ format: 'password' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(72)
  currentPassword!: string;

  @ApiProperty({ minLength: 8, maxLength: 72, format: 'password' })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  newPassword!: string;
}

export interface AuthUserSummaryDto {
  id: string;
  fullName: string;
  role: UserRole;
  operatorId: string | null;
  preferredLanguage: LanguageCode;
}

export interface AuthTokenResponseDto {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  user: AuthUserSummaryDto;
}
