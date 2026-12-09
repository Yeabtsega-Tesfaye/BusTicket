import { HttpStatus, Injectable } from '@nestjs/common';
import { DomainException } from '../../common/exceptions/domain.exception';
import { DatabaseService } from '../../database/database.service';
import type {
  LanguageCode,
  OperatorStatus,
  UserRole,
  UserStatus,
} from '../../database/database.types';
import { AuditLogService } from '../audit/audit-log.service';
import type {
  AuthTokenResponseDto,
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  RegisterPassengerDto,
  ResetPasswordDto,
  VerifyAccountDto,
} from './dto/auth.dto';
import { AuthMailService } from './services/auth-mail.service';
import { AuthRateLimitService } from './services/auth-rate-limit.service';
import { PasswordHashService } from './services/password-hash.service';
import { TokenService } from './services/token.service';
import {
  normalizeEmail,
  normalizeEthiopianPhone,
  normalizeIdentifier,
} from './utils/identifier.util';

interface UserAuthRow {
  id: string;
  full_name: string;
  email: string | null;
  phone_number: string | null;
  password_hash: string;
  role: UserRole;
  status: UserStatus;
  operator_id: string | null;
  preferred_language: LanguageCode;
  operator_status: OperatorStatus | null;
}

/**
 * Orchestrates registration, verification, login, refresh rotation, logout, and password recovery.
 */
@Injectable()
export class AuthService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly passwordHashService: PasswordHashService,
    private readonly tokenService: TokenService,
    private readonly authMailService: AuthMailService,
    private readonly rateLimitService: AuthRateLimitService,
    private readonly auditLogService: AuditLogService,
  ) {}

  /**
   * Registers a Passenger account in PENDING_VERIFICATION state and dispatches OTP via email.
   */
  async registerPassenger(
    dto: RegisterPassengerDto,
    ipAddress?: string | null,
  ): Promise<{ userId: string; verificationRequired: true }> {
    const email = normalizeEmail(dto.email);
    const phone = normalizeEthiopianPhone(dto.phone);
    const preferredLanguage: LanguageCode = dto.preferredLanguage ?? 'en';

    await this.rateLimitService.consumeAttemptOrThrow({
      action: 'REGISTER',
      ipAddress,
      identifier: email,
    });

    const passwordHash = await this.passwordHashService.hash(dto.password);

    let createdUserId: string;
    let verificationOtp: string;

    try {
      const txResult = await this.databaseService.withTransaction(async (trx) => {
        const existing = await trx
          .selectFrom('users')
          .select('id')
          .where((eb) =>
            eb.or([eb('email', '=', email), eb('phone_number', '=', phone)]),
          )
          .executeTakeFirst();

        if (existing) {
          throw new DomainException(
            HttpStatus.CONFLICT,
            'ACCOUNT_EXISTS',
            'An account with this email or phone number already exists.',
          );
        }

        const insertedUser = await trx
          .insertInto('users')
          .values({
            operator_id: null,
            full_name: dto.fullName.trim(),
            email,
            phone_number: phone,
            password_hash: passwordHash,
            role: 'PASSENGER',
            status: 'PENDING_VERIFICATION',
            preferred_language: preferredLanguage,
          })
          .returning(['id'])
          .executeTakeFirstOrThrow();

        await trx
          .insertInto('passenger_profiles')
          .values({
            user_id: insertedUser.id,
            email_verified: false,
            notify_via_push: true,
            notify_via_email: true,
          })
          .execute();

        const otp = await this.tokenService.createVerificationToken(
          insertedUser.id,
          'ACCOUNT_VERIFICATION',
          trx,
        );

        await this.auditLogService.record(
          {
            actorId: insertedUser.id,
            actorRole: 'PASSENGER',
            actionType: 'PASSENGER_REGISTERED',
            targetEntityType: 'User',
            targetEntityId: insertedUser.id,
            ipAddress,
            metadata: { preferredLanguage },
          },
          trx,
        );

        return { userId: insertedUser.id, otp };
      });

      createdUserId = txResult.userId;
      verificationOtp = txResult.otp;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'ACCOUNT_EXISTS',
          'An account with this email or phone number already exists.',
        );
      }
      throw error;
    }

    // Dispatched outside the database transaction so SMTP outages never roll back registration (BR-069).
    await this.authMailService.sendVerificationOtp({
      toEmail: email,
      fullName: dto.fullName.trim(),
      code: verificationOtp,
      language: preferredLanguage,
    });

    return {
      userId: createdUserId,
      verificationRequired: true,
    };
  }

  /**
   * Verifies a 6-digit registration OTP and activates both user and passenger profile atomically.
   */
  async verifyAccount(
    dto: VerifyAccountDto,
    ipAddress?: string | null,
  ): Promise<{ verified: true; status: 'ACTIVE' }> {
    const normalized = normalizeIdentifier(dto.identifier);
    await this.rateLimitService.consumeAttemptOrThrow({
      action: 'VERIFY',
      ipAddress,
      identifier: normalized.value,
    });

    const outcome = await this.databaseService.withTransaction<
      'OK' | 'NOT_FOUND' | 'INVALID_OTP'
    >(async (trx) => {
      const user = await this.findUserByIdentifier(normalized, trx);
      if (!user) {
        return 'NOT_FOUND';
      }

      if (user.status !== 'PENDING_VERIFICATION') {
        return 'INVALID_OTP';
      }

      const validOtp = await this.tokenService.consumeVerificationToken(
        user.id,
        'ACCOUNT_VERIFICATION',
        dto.code,
        trx,
      );

      if (!validOtp) {
        return 'INVALID_OTP';
      }

      await trx
        .updateTable('users')
        .set({ status: 'ACTIVE', updated_at_utc: new Date() })
        .where('id', '=', user.id)
        .execute();

      await trx
        .updateTable('passenger_profiles')
        .set({ email_verified: true, updated_at_utc: new Date() })
        .where('user_id', '=', user.id)
        .execute();

      await this.auditLogService.record(
        {
          actorId: user.id,
          actorRole: user.role,
          actionType: 'ACCOUNT_VERIFIED',
          targetEntityType: 'User',
          targetEntityId: user.id,
          ipAddress,
        },
        trx,
      );

      return 'OK';
    });

    if (outcome === 'NOT_FOUND') {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'NOT_FOUND',
        'Account not found.',
      );
    }

    if (outcome === 'INVALID_OTP') {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'INVALID_OR_EXPIRED_OTP',
        'Verification code is invalid or expired.',
      );
    }

    return { verified: true, status: 'ACTIVE' };
  }

  /**
   * Authenticates a user, enforces BR-004/BR-008 operator rules, and issues JWT + refresh tokens.
   */
  async login(
    dto: LoginDto,
    ipAddress?: string | null,
  ): Promise<AuthTokenResponseDto> {
    const normalized = normalizeIdentifier(dto.identifier);
    const matchedUser = await this.findUserByIdentifier(normalized);

    await this.rateLimitService.consumeAttemptOrThrow({
      action: 'LOGIN',
      ipAddress,
      identifier: normalized.value,
      matchedUserId: matchedUser?.id ?? null,
      matchedOperatorId: matchedUser?.operator_id ?? null,
    });

    if (!matchedUser) {
      await this.passwordHashService.verifyDummy(dto.password);
      throw new DomainException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_CREDENTIALS',
        'Invalid login credentials.',
      );
    }

    const passwordValid = await this.passwordHashService.verify(
      matchedUser.password_hash,
      dto.password,
    );
    if (!passwordValid) {
      throw new DomainException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_CREDENTIALS',
        'Invalid login credentials.',
      );
    }

    this.assertLoginEligibility(matchedUser);
    this.rateLimitService.clearLoginAttempts(ipAddress, normalized.value);

    const tokens = await this.databaseService.withTransaction(async (trx) => {
      const issued = await this.tokenService.issueSessionTokens(
        {
          id: matchedUser.id,
          role: matchedUser.role,
          operatorId: matchedUser.operator_id,
          preferredLanguage: matchedUser.preferred_language,
        },
        trx,
      );

      await this.auditLogService.record(
        {
          actorId: matchedUser.id,
          actorRole: matchedUser.role,
          operatorId: matchedUser.operator_id,
          actionType: 'USER_LOGIN',
          targetEntityType: 'User',
          targetEntityId: matchedUser.id,
          ipAddress,
        },
        trx,
      );

      return issued;
    });

    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresInSeconds: tokens.expiresInSeconds,
      user: {
        id: matchedUser.id,
        fullName: matchedUser.full_name,
        role: matchedUser.role,
        operatorId: matchedUser.operator_id,
        preferredLanguage: matchedUser.preferred_language,
      },
    };
  }

  /**
   * Rotates a single-use refresh token and issues a fresh access + refresh token pair.
   */
  async refresh(
    refreshToken: string,
    ipAddress?: string | null,
  ): Promise<AuthTokenResponseDto> {
    const rotated = await this.tokenService.rotateRefreshToken(
      refreshToken,
      ipAddress,
    );

    return {
      accessToken: rotated.tokens.accessToken,
      refreshToken: rotated.tokens.refreshToken,
      expiresInSeconds: rotated.tokens.expiresInSeconds,
      user: rotated.user,
    };
  }

  /**
   * Revokes the authenticated caller's active refresh token server-side (FR-003).
   */
  async logout(
    userId: string,
    role: UserRole,
    operatorId: string | null,
    refreshToken: string,
    ipAddress?: string | null,
  ): Promise<void> {
    await this.tokenService.revokeRefreshTokenForUser(userId, refreshToken);
    await this.auditLogService.record({
      actorId: userId,
      actorRole: role,
      operatorId,
      actionType: 'USER_LOGOUT',
      targetEntityType: 'User',
      targetEntityId: userId,
      ipAddress,
    });
  }

  /**
   * Initiates single-use password recovery without leaking account existence (FR-004).
   */
  async forgotPassword(
    dto: ForgotPasswordDto,
    ipAddress?: string | null,
  ): Promise<{ accepted: true }> {
    const normalized = normalizeIdentifier(dto.identifier);
    await this.rateLimitService.consumeAttemptOrThrow({
      action: 'PASSWORD_RECOVERY',
      ipAddress,
      identifier: normalized.value,
    });

    const user = await this.findUserByIdentifier(normalized);
    if (user && user.status === 'ACTIVE' && user.email) {
      const resetToken = await this.databaseService.withTransaction(
        async (trx) => {
          const rawToken = await this.tokenService.createVerificationToken(
            user.id,
            'PASSWORD_RESET',
            trx,
          );
          await this.auditLogService.record(
            {
              actorId: user.id,
              actorRole: user.role,
              operatorId: user.operator_id,
              actionType: 'PASSWORD_RESET_REQUESTED',
              targetEntityType: 'User',
              targetEntityId: user.id,
              ipAddress,
            },
            trx,
          );
          return rawToken;
        },
      );

      await this.authMailService.sendPasswordResetToken({
        toEmail: user.email,
        fullName: user.full_name,
        token: resetToken,
        language: user.preferred_language,
      });
    }

    return { accepted: true };
  }

  /**
   * Completes password reset using a single-use token and revokes all active refresh tokens (FR-004).
   */
  async resetPassword(
    dto: ResetPasswordDto,
    ipAddress?: string | null,
  ): Promise<{ reset: true }> {
    const normalized = normalizeIdentifier(dto.identifier);
    await this.rateLimitService.consumeAttemptOrThrow({
      action: 'PASSWORD_RECOVERY',
      ipAddress,
      identifier: normalized.value,
    });

    const newHash = await this.passwordHashService.hash(dto.newPassword);

    const outcome = await this.databaseService.withTransaction<
      'OK' | 'INVALID_TOKEN'
    >(async (trx) => {
      const user = await this.findUserByIdentifier(normalized, trx);
      if (!user || user.status !== 'ACTIVE') {
        return 'INVALID_TOKEN';
      }

      const validToken = await this.tokenService.consumeVerificationToken(
        user.id,
        'PASSWORD_RESET',
        dto.token,
        trx,
      );
      if (!validToken) {
        return 'INVALID_TOKEN';
      }

      await trx
        .updateTable('users')
        .set({ password_hash: newHash, updated_at_utc: new Date() })
        .where('id', '=', user.id)
        .execute();

      await this.tokenService.revokeAllForUser(user.id, trx);

      await this.auditLogService.record(
        {
          actorId: user.id,
          actorRole: user.role,
          operatorId: user.operator_id,
          actionType: 'PASSWORD_RESET',
          targetEntityType: 'User',
          targetEntityId: user.id,
          ipAddress,
        },
        trx,
      );

      return 'OK';
    });

    if (outcome === 'INVALID_TOKEN') {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'INVALID_OR_EXPIRED_RESET_TOKEN',
        'Password reset token is invalid or expired.',
      );
    }

    return { reset: true };
  }

  /**
   * Changes the authenticated user's password and revokes active refresh sessions (FR-005).
   */
  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
    ipAddress?: string | null,
  ): Promise<{ updated: true }> {
    if (dto.currentPassword === dto.newPassword) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'New password must differ from current password.',
      );
    }

    const user = await this.databaseService.db
      .selectFrom('users')
      .select(['id', 'role', 'operator_id', 'password_hash', 'status'])
      .where('id', '=', userId)
      .executeTakeFirst();

    if (!user || user.status !== 'ACTIVE') {
      throw new DomainException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authenticated account is not active.',
      );
    }

    const currentMatches = await this.passwordHashService.verify(
      user.password_hash,
      dto.currentPassword,
    );
    if (!currentMatches) {
      throw new DomainException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_CREDENTIALS',
        'Current password is incorrect.',
      );
    }

    const newHash = await this.passwordHashService.hash(dto.newPassword);

    await this.databaseService.withTransaction(async (trx) => {
      await trx
        .updateTable('users')
        .set({ password_hash: newHash, updated_at_utc: new Date() })
        .where('id', '=', user.id)
        .execute();

      await this.tokenService.revokeAllForUser(user.id, trx);

      await this.auditLogService.record(
        {
          actorId: user.id,
          actorRole: user.role,
          operatorId: user.operator_id,
          actionType: 'PASSWORD_CHANGED',
          targetEntityType: 'User',
          targetEntityId: user.id,
          ipAddress,
        },
        trx,
      );
    });

    return { updated: true };
  }

  private assertLoginEligibility(user: UserAuthRow): void {
    // BR-004 blocks PENDING_APPROVAL/REJECTED operators before account verification checks; BR-008 allows SUSPENDED operator fulfillment logins.
    if (
      (user.role === 'OPERATOR_MANAGER' || user.role === 'OPERATOR_STAFF') &&
      (user.operator_status === 'PENDING_APPROVAL' ||
        user.operator_status === 'REJECTED')
    ) {
      throw new DomainException(
        HttpStatus.FORBIDDEN,
        'OPERATOR_NOT_APPROVED',
        'Operator onboarding application is not approved.',
      );
    }

    if (user.status === 'PENDING_VERIFICATION') {
      throw new DomainException(
        HttpStatus.FORBIDDEN,
        'ACCOUNT_NOT_VERIFIED',
        'Account verification is required before logging in.',
      );
    }
    if (user.status === 'SUSPENDED') {
      throw new DomainException(
        HttpStatus.FORBIDDEN,
        'ACCOUNT_SUSPENDED',
        'User account is suspended.',
      );
    }
    if (user.status === 'INACTIVE') {
      throw new DomainException(
        HttpStatus.FORBIDDEN,
        'ACCOUNT_INACTIVE',
        'User account is inactive.',
      );
    }
  }

  private async findUserByIdentifier(
    normalized: ReturnType<typeof normalizeIdentifier>,
    executor: Pick<DatabaseService['db'], 'selectFrom'> = this.databaseService
      .db,
  ): Promise<UserAuthRow | undefined> {
    const query = executor
      .selectFrom('users')
      .leftJoin('operators', 'operators.id', 'users.operator_id')
      .select([
        'users.id',
        'users.full_name',
        'users.email',
        'users.phone_number',
        'users.password_hash',
        'users.role',
        'users.status',
        'users.operator_id',
        'users.preferred_language',
        'operators.status as operator_status',
      ]);

    if (normalized.kind === 'phone') {
      return query
        .where('users.phone_number', '=', normalized.value)
        .executeTakeFirst();
    }
    return query.where('users.email', '=', normalized.value).executeTakeFirst();
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === '23505'
  );
}
