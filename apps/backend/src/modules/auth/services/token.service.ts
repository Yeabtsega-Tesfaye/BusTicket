import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Transaction } from 'kysely';
import { DomainException } from '../../../common/exceptions/domain.exception';
import { DatabaseService } from '../../../database/database.service';
import type {
  Database,
  LanguageCode,
  TokenPurpose,
  UserRole,
} from '../../../database/database.types';
import { AuditLogService } from '../../audit/audit-log.service';

export interface AccessTokenClaims {
  sub: string;
  role: UserRole;
  operatorId: string | null;
}

export interface IssuedAuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
}

const VERIFICATION_TTL_MINUTES = 15;
const MAX_VERIFICATION_ATTEMPTS = 5;

/**
 * Issues short-lived JWT access tokens, rotating opaque refresh tokens, and single-use verification codes.
 */
@Injectable()
export class TokenService {
  private readonly accessSecret: string;
  private readonly accessTtlSeconds: number;
  private readonly refreshTtlDays: number;

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly databaseService: DatabaseService,
    private readonly auditLogService: AuditLogService,
  ) {
    this.accessSecret =
      this.configService.getOrThrow<string>('JWT_ACCESS_SECRET');
    this.accessTtlSeconds =
      this.configService.get<number>('JWT_ACCESS_TTL_SECONDS') ?? 900;
    this.refreshTtlDays =
      this.configService.get<number>('JWT_REFRESH_TTL_DAYS') ?? 14;
  }

  /**
   * Computes a SHA-256 hex digest for storing refresh and verification tokens safely at rest.
   */
  hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  /**
   * Signs a short-lived JWT access token embedding sub, role, and operatorId (TTL <= 15m).
   */
  async signAccessToken(claims: AccessTokenClaims): Promise<string> {
    return this.jwtService.signAsync(claims, {
      secret: this.accessSecret,
      expiresIn: this.accessTtlSeconds,
    });
  }

  /**
   * Verifies a Bearer JWT access token and returns its typed claims.
   */
  async verifyAccessToken(token: string): Promise<AccessTokenClaims> {
    try {
      const payload = await this.jwtService.verifyAsync<AccessTokenClaims>(
        token,
        { secret: this.accessSecret },
      );
      if (!payload.sub || !payload.role) {
        throw new DomainException(
          HttpStatus.UNAUTHORIZED,
          'UNAUTHORIZED',
          'Invalid authentication token.',
        );
      }
      return {
        sub: payload.sub,
        role: payload.role,
        operatorId: payload.operatorId ?? null,
      };
    } catch (error) {
      if (error instanceof DomainException) {
        throw error;
      }
      const isExpired =
        error instanceof Error && error.name === 'TokenExpiredError';
      throw new DomainException(
        HttpStatus.UNAUTHORIZED,
        isExpired ? 'TOKEN_EXPIRED' : 'UNAUTHORIZED',
        isExpired
          ? 'Authentication token has expired.'
          : 'Invalid authentication token.',
      );
    }
  }

  /**
   * Creates a new refresh-token family record and returns access + refresh tokens.
   */
  async issueSessionTokens(
    user: {
      id: string;
      role: UserRole;
      operatorId: string | null;
      preferredLanguage: LanguageCode;
    },
    trx?: Transaction<Database>,
    tokenFamilyId: string = randomUUID(),
  ): Promise<IssuedAuthTokens> {
    const rawRefreshToken = randomBytes(32).toString('base64url');
    const tokenHash = this.hashToken(rawRefreshToken);
    const expiresAt = new Date(
      Date.now() + this.refreshTtlDays * 24 * 60 * 60 * 1000,
    );

    const executor = trx ?? this.databaseService.db;
    await executor
      .insertInto('refresh_tokens')
      .values({
        user_id: user.id,
        token_family_id: tokenFamilyId,
        token_hash: tokenHash,
        expires_at_utc: expiresAt,
      })
      .execute();

    const accessToken = await this.signAccessToken({
      sub: user.id,
      role: user.role,
      operatorId: user.operatorId,
    });

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      expiresInSeconds: this.accessTtlSeconds,
    };
  }

  /**
   * Atomically validates and rotates a single-use refresh token, committing family revocation on replay.
   */
  async rotateRefreshToken(
    rawRefreshToken: string,
    ipAddress?: string | null,
  ): Promise<{
    tokens: IssuedAuthTokens;
    user: {
      id: string;
      fullName: string;
      role: UserRole;
      operatorId: string | null;
      preferredLanguage: LanguageCode;
    };
  }> {
    const tokenHash = this.hashToken(rawRefreshToken);

    type RotationOutcome =
      | {
          outcome: 'OK';
          tokens: IssuedAuthTokens;
          user: {
            id: string;
            fullName: string;
            role: UserRole;
            operatorId: string | null;
            preferredLanguage: LanguageCode;
          };
        }
      | { outcome: 'ERROR'; statusCode: HttpStatus; code: string; message: string };

    const result = await this.databaseService.withTransaction<RotationOutcome>(
      async (trx) => {
        const existingToken = await trx
          .selectFrom('refresh_tokens')
          .selectAll()
          .where('token_hash', '=', tokenHash)
          .forUpdate()
          .executeTakeFirst();

        if (!existingToken) {
          return {
            outcome: 'ERROR',
            statusCode: HttpStatus.UNAUTHORIZED,
            code: 'INVALID_OR_REVOKED_REFRESH_TOKEN',
            message: 'Refresh token is invalid or revoked.',
          };
        }

        if (existingToken.revoked_at_utc !== null) {
          await trx
            .updateTable('refresh_tokens')
            .set({ revoked_at_utc: new Date() })
            .where('token_family_id', '=', existingToken.token_family_id)
            .where('revoked_at_utc', 'is', null)
            .execute();

          await this.auditLogService.record(
            {
              actorId: existingToken.user_id,
              actionType: 'REFRESH_TOKEN_REUSE_DETECTED',
              targetEntityType: 'RefreshToken',
              targetEntityId: existingToken.id,
              ipAddress,
              metadata: { tokenFamilyId: existingToken.token_family_id },
            },
            trx,
          );

          return {
            outcome: 'ERROR',
            statusCode: HttpStatus.UNAUTHORIZED,
            code: 'INVALID_OR_REVOKED_REFRESH_TOKEN',
            message: 'Refresh token has already been used or revoked.',
          };
        }

        if (existingToken.expires_at_utc.getTime() <= Date.now()) {
          await trx
            .updateTable('refresh_tokens')
            .set({ revoked_at_utc: new Date() })
            .where('id', '=', existingToken.id)
            .execute();

          return {
            outcome: 'ERROR',
            statusCode: HttpStatus.UNAUTHORIZED,
            code: 'INVALID_OR_REVOKED_REFRESH_TOKEN',
            message: 'Refresh token has expired.',
          };
        }

        const userRow = await trx
          .selectFrom('users')
          .leftJoin('operators', 'operators.id', 'users.operator_id')
          .select([
            'users.id',
            'users.full_name',
            'users.role',
            'users.status as user_status',
            'users.operator_id',
            'users.preferred_language',
            'operators.status as operator_status',
          ])
          .where('users.id', '=', existingToken.user_id)
          .executeTakeFirst();

        if (!userRow) {
          return {
            outcome: 'ERROR',
            statusCode: HttpStatus.UNAUTHORIZED,
            code: 'INVALID_OR_REVOKED_REFRESH_TOKEN',
            message: 'User session is invalid.',
          };
        }

        if (userRow.user_status !== 'ACTIVE') {
          await trx
            .updateTable('refresh_tokens')
            .set({ revoked_at_utc: new Date() })
            .where('user_id', '=', userRow.id)
            .where('revoked_at_utc', 'is', null)
            .execute();

          const code =
            userRow.user_status === 'SUSPENDED'
              ? 'ACCOUNT_SUSPENDED'
              : 'ACCOUNT_INACTIVE';
          return {
            outcome: 'ERROR',
            statusCode: HttpStatus.FORBIDDEN,
            code,
            message: 'User account is not active.',
          };
        }

        if (
          (userRow.role === 'OPERATOR_MANAGER' ||
            userRow.role === 'OPERATOR_STAFF') &&
          (userRow.operator_status === 'PENDING_APPROVAL' ||
            userRow.operator_status === 'REJECTED')
        ) {
          return {
            outcome: 'ERROR',
            statusCode: HttpStatus.FORBIDDEN,
            code: 'OPERATOR_NOT_APPROVED',
            message: 'Operator onboarding application is not approved.',
          };
        }

        await trx
          .updateTable('refresh_tokens')
          .set({ revoked_at_utc: new Date() })
          .where('id', '=', existingToken.id)
          .execute();

        const tokens = await this.issueSessionTokens(
          {
            id: userRow.id,
            role: userRow.role,
            operatorId: userRow.operator_id,
            preferredLanguage: userRow.preferred_language,
          },
          trx,
          existingToken.token_family_id,
        );

        return {
          outcome: 'OK',
          tokens,
          user: {
            id: userRow.id,
            fullName: userRow.full_name,
            role: userRow.role,
            operatorId: userRow.operator_id,
            preferredLanguage: userRow.preferred_language,
          },
        };
      },
    );

    if (result.outcome === 'ERROR') {
      throw new DomainException(result.statusCode, result.code, result.message);
    }

    return {
      tokens: result.tokens,
      user: result.user,
    };
  }

  /**
   * Revokes a caller's own refresh token idempotently.
   */
  async revokeRefreshTokenForUser(
    userId: string,
    rawRefreshToken: string,
  ): Promise<void> {
    const tokenHash = this.hashToken(rawRefreshToken);
    await this.databaseService.db
      .updateTable('refresh_tokens')
      .set({ revoked_at_utc: new Date() })
      .where('token_hash', '=', tokenHash)
      .where('user_id', '=', userId)
      .where('revoked_at_utc', 'is', null)
      .execute();
  }

  /**
   * Revokes all active refresh tokens belonging to a user (e.g., password reset/change or staff deactivation).
   */
  async revokeAllForUser(
    userId: string,
    trx?: Transaction<Database>,
  ): Promise<void> {
    const executor = trx ?? this.databaseService.db;
    await executor
      .updateTable('refresh_tokens')
      .set({ revoked_at_utc: new Date() })
      .where('user_id', '=', userId)
      .where('revoked_at_utc', 'is', null)
      .execute();
  }

  /**
   * Issues a new single-use OTP or password-reset token and invalidates prior unused tokens of the same purpose.
   */
  async createVerificationToken(
    userId: string,
    purpose: TokenPurpose,
    trx: Transaction<Database>,
  ): Promise<string> {
    const rawCode =
      purpose === 'ACCOUNT_VERIFICATION'
        ? String(randomInt(0, 1_000_000)).padStart(6, '0')
        : randomBytes(24).toString('base64url');
    const codeHash = this.hashToken(rawCode);
    const expiresAt = new Date(
      Date.now() + VERIFICATION_TTL_MINUTES * 60 * 1000,
    );

    await trx
      .updateTable('verification_tokens')
      .set({ used_at_utc: new Date() })
      .where('user_id', '=', userId)
      .where('purpose', '=', purpose)
      .where('used_at_utc', 'is', null)
      .execute();

    await trx
      .insertInto('verification_tokens')
      .values({
        user_id: userId,
        purpose,
        code_hash: codeHash,
        attempt_count: 0,
        expires_at_utc: expiresAt,
      })
      .execute();

    return rawCode;
  }

  /**
   * Verifies and atomically consumes a single-use OTP or reset token, capping failed attempts at 5.
   */
  async consumeVerificationToken(
    userId: string,
    purpose: TokenPurpose,
    rawCode: string,
    trx: Transaction<Database>,
  ): Promise<boolean> {
    const latestToken = await trx
      .selectFrom('verification_tokens')
      .selectAll()
      .where('user_id', '=', userId)
      .where('purpose', '=', purpose)
      .where('used_at_utc', 'is', null)
      .orderBy('created_at_utc', 'desc')
      .limit(1)
      .forUpdate()
      .executeTakeFirst();

    if (!latestToken) {
      return false;
    }

    if (
      latestToken.expires_at_utc.getTime() <= Date.now() ||
      latestToken.attempt_count >= MAX_VERIFICATION_ATTEMPTS
    ) {
      await trx
        .updateTable('verification_tokens')
        .set({ used_at_utc: new Date() })
        .where('id', '=', latestToken.id)
        .execute();
      return false;
    }

    const candidateHash = this.hashToken(rawCode.trim());
    if (latestToken.code_hash !== candidateHash) {
      const nextAttempts = latestToken.attempt_count + 1;
      await trx
        .updateTable('verification_tokens')
        .set({
          attempt_count: nextAttempts,
          ...(nextAttempts >= MAX_VERIFICATION_ATTEMPTS
            ? { used_at_utc: new Date() }
            : {}),
        })
        .where('id', '=', latestToken.id)
        .execute();
      return false;
    }

    await trx
      .updateTable('verification_tokens')
      .set({ used_at_utc: new Date() })
      .where('id', '=', latestToken.id)
      .execute();

    return true;
  }
}
