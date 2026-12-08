import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import {
  CurrentUser,
  Public,
  type AuthenticatedUser,
} from '../../common/decorators/auth.decorators';
import { AuthService } from './auth.service';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  RefreshTokenDto,
  RegisterPassengerDto,
  ResetPasswordDto,
  VerifyAccountDto,
  type AuthTokenResponseDto,
} from './dto/auth.dto';

@ApiTags('1. Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /**
   * Registers a new Passenger account and dispatches a verification OTP (FR-001, FR-106).
   */
  @Public()
  @Post('register')
  @ApiOperation({ summary: 'Register a new Passenger account' })
  @ApiCreatedResponse({
    description: 'Passenger registered; verification required.',
  })
  async register(
    @Body() dto: RegisterPassengerDto,
    @Req() req: Request,
  ): Promise<{ userId: string; verificationRequired: boolean }> {
    return this.authService.registerPassenger(dto, req.ip);
  }

  /**
   * Verifies Passenger registration OTP code and activates account (FR-001).
   */
  @Public()
  @Post('verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify Passenger registration code' })
  @ApiOkResponse({ description: 'Account verified and activated.' })
  async verify(
    @Body() dto: VerifyAccountDto,
    @Req() req: Request,
  ): Promise<{ verified: boolean; status: string }> {
    return this.authService.verifyAccount(dto, req.ip);
  }

  /**
   * Authenticates any registered user and issues JWT access + refresh tokens (FR-002, FR-006).
   */
  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Authenticate user and issue JWT access + refresh tokens',
  })
  @ApiOkResponse({ description: 'Authenticated successfully.' })
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
  ): Promise<AuthTokenResponseDto> {
    return this.authService.login(dto, req.ip);
  }

  /**
   * Rotates a valid refresh token and issues a fresh access + refresh token pair (FR-002, FR-018).
   */
  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Rotate refresh token and issue new JWT access token',
  })
  @ApiOkResponse({ description: 'Tokens rotated.' })
  async refresh(
    @Body() dto: RefreshTokenDto,
    @Req() req: Request,
  ): Promise<AuthTokenResponseDto> {
    return this.authService.refresh(dto.refreshToken, req.ip);
  }

  /**
   * Revokes the authenticated user's refresh token server-side (FR-003).
   */
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth('BearerAuth')
  @ApiOperation({ summary: 'Revoke active refresh token on backend' })
  @ApiNoContentResponse({ description: 'Logged out; refresh token revoked.' })
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: RefreshTokenDto,
    @Req() req: Request,
  ): Promise<void> {
    await this.authService.logout(
      user.sub,
      user.role,
      user.operatorId,
      dto.refreshToken,
      req.ip,
    );
  }

  /**
   * Initiates single-use time-limited password recovery (FR-004).
   */
  @Public()
  @Post('password/forgot')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Initiate single-use time-limited password recovery',
  })
  @ApiAcceptedResponse({
    description: 'Recovery instructions dispatched if account exists.',
  })
  async forgotPassword(
    @Body() dto: ForgotPasswordDto,
    @Req() req: Request,
  ): Promise<{ accepted: boolean }> {
    return this.authService.forgotPassword(dto, req.ip);
  }

  /**
   * Completes password reset using a single-use recovery token (FR-004).
   */
  @Public()
  @Post('password/reset')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Complete password reset using recovery token' })
  @ApiOkResponse({ description: 'Password reset successfully.' })
  async resetPassword(
    @Body() dto: ResetPasswordDto,
    @Req() req: Request,
  ): Promise<{ reset: boolean }> {
    return this.authService.resetPassword(dto, req.ip);
  }

  /**
   * Changes the authenticated user's password and revokes active sessions (FR-005).
   */
  @Patch('password/change')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('BearerAuth')
  @ApiOperation({ summary: 'Change password for authenticated user' })
  @ApiOkResponse({ description: 'Password updated.' })
  async changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
    @Req() req: Request,
  ): Promise<{ updated: boolean }> {
    return this.authService.changePassword(user.sub, dto, req.ip);
  }
}
