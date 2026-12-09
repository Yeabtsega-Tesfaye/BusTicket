import { HttpStatus, Injectable } from '@nestjs/common';
import type { Kysely, Transaction } from 'kysely';
import { DomainException } from '../../common/exceptions/domain.exception';
import { isPgUniqueViolation } from '../../common/utils/pg-errors.util';
import { DatabaseService } from '../../database/database.service';
import type { Database } from '../../database/database.types';
import { AuditLogService } from '../audit/audit-log.service';
import { normalizeEthiopianPhone } from '../auth/utils/identifier.util';
import type {
  PassengerProfileDto,
  UpdatePassengerProfileDto,
} from './dto/passengers.dto';

/**
 * Manages authenticated Passenger profiles, EN/AM preference (`FR-106`, `BR-074`),
 * and notification/FCM settings (`FR-007`, `FR-088`).
 */
@Injectable()
export class PassengersService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly auditLogService: AuditLogService,
  ) {}

  async getMyProfile(passengerId: string): Promise<PassengerProfileDto> {
    return this.loadProfileOrThrow(this.databaseService.db, passengerId);
  }

  async updateMyProfile(
    passengerId: string,
    dto: UpdatePassengerProfileDto,
    ipAddress?: string | null,
  ): Promise<PassengerProfileDto> {
    if (
      dto.fullName === undefined &&
      dto.phone === undefined &&
      dto.preferredLanguage === undefined &&
      dto.pushEnabled === undefined &&
      dto.emailNotificationsEnabled === undefined &&
      dto.fcmDeviceToken === undefined
    ) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'At least one profile field must be provided for update.',
      );
    }

    const nextPhone =
      dto.phone !== undefined ? normalizeEthiopianPhone(dto.phone) : undefined;
    const nextFullName =
      dto.fullName !== undefined ? dto.fullName.trim() : undefined;
    if (nextFullName !== undefined && nextFullName.length < 2) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'fullName must contain at least 2 characters.',
      );
    }

    const now = new Date();

    try {
      return await this.databaseService.withTransaction(async (trx) => {
        const user = await trx
          .selectFrom('users')
          .selectAll()
          .where('id', '=', passengerId)
          .where('role', '=', 'PASSENGER')
          .forUpdate()
          .executeTakeFirst();

        if (!user) {
          throw new DomainException(
            HttpStatus.NOT_FOUND,
            'NOT_FOUND',
            'Passenger account not found.',
          );
        }

        if (nextPhone !== undefined && nextPhone !== user.phone_number) {
          const conflicting = await trx
            .selectFrom('users')
            .select('id')
            .where('phone_number', '=', nextPhone)
            .where('id', '!=', passengerId)
            .executeTakeFirst();

          if (conflicting) {
            throw new DomainException(
              HttpStatus.CONFLICT,
              'ACCOUNT_EXISTS',
              'This phone number is already associated with another account.',
            );
          }
        }

        await trx
          .updateTable('users')
          .set({
            full_name: nextFullName ?? user.full_name,
            phone_number: nextPhone ?? user.phone_number,
            preferred_language:
              dto.preferredLanguage ?? user.preferred_language,
            updated_at_utc: now,
          })
          .where('id', '=', passengerId)
          .execute();

        const trimmedToken =
          dto.fcmDeviceToken !== undefined
            ? dto.fcmDeviceToken.trim() || null
            : undefined;

        const updateFields: {
          fcm_device_token?: string | null;
          notify_via_push?: boolean;
          notify_via_email?: boolean;
          updated_at_utc: Date;
        } = {
          updated_at_utc: now,
        };
        if (trimmedToken !== undefined) {
          updateFields.fcm_device_token = trimmedToken;
        }
        if (dto.pushEnabled !== undefined) {
          updateFields.notify_via_push = dto.pushEnabled;
        }
        if (dto.emailNotificationsEnabled !== undefined) {
          updateFields.notify_via_email = dto.emailNotificationsEnabled;
        }

        await trx
          .insertInto('passenger_profiles')
          .values({
            user_id: passengerId,
            fcm_device_token: trimmedToken ?? null,
            notify_via_push: dto.pushEnabled ?? true,
            notify_via_email: dto.emailNotificationsEnabled ?? true,
            updated_at_utc: now,
          })
          .onConflict((oc) => oc.column('user_id').doUpdateSet(updateFields))
          .execute();

        await this.auditLogService.record(
          {
            actorId: passengerId,
            actorRole: 'PASSENGER',
            operatorId: null,
            actionType: 'PASSENGER_PROFILE_UPDATED',
            targetEntityType: 'User',
            targetEntityId: passengerId,
            ipAddress,
            metadata: {
              preferredLanguage:
                dto.preferredLanguage ?? user.preferred_language,
              pushEnabledChanged: dto.pushEnabled !== undefined,
              emailNotificationsEnabledChanged:
                dto.emailNotificationsEnabled !== undefined,
              fcmDeviceTokenUpdated: dto.fcmDeviceToken !== undefined,
            },
          },
          trx,
        );

        return this.loadProfileOrThrow(trx, passengerId);
      });
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'ACCOUNT_EXISTS',
          'This phone number is already associated with another account.',
        );
      }
      throw error;
    }
  }

  private async loadProfileOrThrow(
    executor: Kysely<Database> | Transaction<Database>,
    passengerId: string,
  ): Promise<PassengerProfileDto> {
    const row = await executor
      .selectFrom('users as u')
      .leftJoin('passenger_profiles as pp', 'pp.user_id', 'u.id')
      .select([
        'u.id',
        'u.full_name',
        'u.email',
        'u.phone_number',
        'u.preferred_language',
        'pp.notify_via_push',
        'pp.notify_via_email',
      ])
      .where('u.id', '=', passengerId)
      .where('u.role', '=', 'PASSENGER')
      .executeTakeFirst();

    if (!row) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'NOT_FOUND',
        'Passenger account not found.',
      );
    }

    return {
      id: row.id,
      fullName: row.full_name,
      email: row.email,
      phone: row.phone_number,
      preferredLanguage: row.preferred_language,
      pushEnabled: row.notify_via_push ?? true,
      emailNotificationsEnabled: row.notify_via_email ?? true,
    };
  }
}
