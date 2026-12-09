import { HttpStatus, Injectable } from '@nestjs/common';
import type { Selectable } from 'kysely';
import { DomainException } from '../../common/exceptions/domain.exception';
import { isPgUniqueViolation } from '../../common/utils/pg-errors.util';
import { DatabaseService } from '../../database/database.service';
import type { UsersTable } from '../../database/database.types';
import { AuditLogService } from '../audit/audit-log.service';
import { PasswordHashService } from '../auth/services/password-hash.service';
import { TokenService } from '../auth/services/token.service';
import {
  normalizeEmail,
  normalizeEthiopianPhone,
} from '../auth/utils/identifier.util';
import type { CreateStaffDto, UpdateStaffDto } from '../staff/dto/staff.dto';
import type { AdminUserAccountDto } from './dto/admin-governance.dto';

function toAdminUserDto(row: Selectable<UsersTable>): AdminUserAccountDto {
  return {
    id: row.id,
    operatorId: row.operator_id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone_number,
    status: row.status === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE',
  };
}

/**
 * Manages SYSTEM_ADMIN accounts, anti-lockout guards (`FR-098`), and audit logging (`FR-099`).
 */
@Injectable()
export class AdminUsersService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly passwordHashService: PasswordHashService,
    private readonly tokenService: TokenService,
    private readonly auditLogService: AuditLogService,
  ) {}

  /**
   * Lists all System Administrator accounts.
   */
  async listSystemAdmins(): Promise<{ data: AdminUserAccountDto[] }> {
    const rows = await this.databaseService.db
      .selectFrom('users')
      .selectAll()
      .where('role', '=', 'SYSTEM_ADMIN')
      .orderBy('created_at_utc', 'desc')
      .execute();

    return {
      data: rows.map(toAdminUserDto),
    };
  }

  /**
   * Provisions a new active SYSTEM_ADMIN account (`operator_id IS NULL`) and records an audit entry (`FR-098`).
   */
  async createSystemAdmin(
    actorAdminId: string,
    dto: CreateStaffDto,
    ipAddress?: string | null,
  ): Promise<AdminUserAccountDto> {
    const fullName = dto.fullName.trim();
    const email = normalizeEmail(dto.email);
    const phone = normalizeEthiopianPhone(dto.phone);
    const passwordHash = await this.passwordHashService.hash(dto.password);

    try {
      return await this.databaseService.withTransaction(async (trx) => {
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

        const inserted = await trx
          .insertInto('users')
          .values({
            operator_id: null,
            full_name: fullName,
            email,
            phone_number: phone,
            password_hash: passwordHash,
            role: 'SYSTEM_ADMIN',
            status: 'ACTIVE',
            preferred_language: 'en',
          })
          .returningAll()
          .executeTakeFirstOrThrow();

        await this.auditLogService.record(
          {
            actorId: actorAdminId,
            actorRole: 'SYSTEM_ADMIN',
            actionType: 'SYSTEM_ADMIN_CREATED',
            targetEntityType: 'User',
            targetEntityId: inserted.id,
            ipAddress,
            metadata: {
              email,
              phone,
            },
          },
          trx,
        );

        return toAdminUserDto(inserted);
      });
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'ACCOUNT_EXISTS',
          'An account with this email or phone number already exists.',
        );
      }
      throw error;
    }
  }

  /**
   * Updates or deactivates a System Administrator account, preventing self-deactivation or locking out the last active admin (`FR-098`).
   */
  async updateSystemAdmin(
    actorAdminId: string,
    targetAdminId: string,
    dto: UpdateStaffDto,
    ipAddress?: string | null,
  ): Promise<AdminUserAccountDto> {
    const normalizedPhone = dto.phone ? normalizeEthiopianPhone(dto.phone) : undefined;
    const trimmedName = dto.fullName?.trim();

    if (
      trimmedName === undefined &&
      normalizedPhone === undefined &&
      dto.status === undefined
    ) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'At least one field (fullName, phone, status) must be provided.',
      );
    }

    try {
      return await this.databaseService.withTransaction(async (trx) => {
        const activeAdmins = await trx
          .selectFrom('users')
          .select(['id', 'status'])
          .where('role', '=', 'SYSTEM_ADMIN')
          .where('status', '=', 'ACTIVE')
          .forUpdate()
          .execute();

        const targetUser = await trx
          .selectFrom('users')
          .selectAll()
          .where('id', '=', targetAdminId)
          .where('role', '=', 'SYSTEM_ADMIN')
          .forUpdate()
          .executeTakeFirst();

        if (!targetUser) {
          throw new DomainException(
            HttpStatus.NOT_FOUND,
            'ADMIN_USER_NOT_FOUND',
            'System administrator account not found.',
          );
        }

        if (dto.status === 'INACTIVE') {
          if (targetAdminId === actorAdminId) {
            throw new DomainException(
              HttpStatus.CONFLICT,
              'CANNOT_DEACTIVATE_LAST_ADMIN',
              'System administrators cannot deactivate their own account.',
            );
          }

          if (targetUser.status === 'ACTIVE' && activeAdmins.length <= 1) {
            throw new DomainException(
              HttpStatus.CONFLICT,
              'CANNOT_DEACTIVATE_LAST_ADMIN',
              'Cannot deactivate the last remaining active System Administrator.',
            );
          }
        }

        const updated = await trx
          .updateTable('users')
          .set({
            ...(trimmedName !== undefined ? { full_name: trimmedName } : {}),
            ...(normalizedPhone !== undefined ? { phone_number: normalizedPhone } : {}),
            ...(dto.status !== undefined ? { status: dto.status } : {}),
            updated_at_utc: new Date(),
          })
          .where('id', '=', targetAdminId)
          .returningAll()
          .executeTakeFirstOrThrow();

        if (dto.status === 'INACTIVE') {
          await this.tokenService.revokeAllForUser(targetAdminId, trx);
        }

        await this.auditLogService.record(
          {
            actorId: actorAdminId,
            actorRole: 'SYSTEM_ADMIN',
            actionType: 'SYSTEM_ADMIN_UPDATED',
            targetEntityType: 'User',
            targetEntityId: targetAdminId,
            ipAddress,
            metadata: {
              previousStatus: targetUser.status,
              newStatus: updated.status,
            },
          },
          trx,
        );

        return toAdminUserDto(updated);
      });
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'ACCOUNT_EXISTS',
          'Another account already uses this phone number.',
        );
      }
      throw error;
    }
  }
}
