import { HttpStatus, Injectable } from '@nestjs/common';
import {
  buildPaginationMeta,
  type PaginationMeta,
} from '../../common/dto/pagination-query.dto';
import { DomainException } from '../../common/exceptions/domain.exception';
import { isPgUniqueViolation } from '../../common/utils/pg-errors.util';
import { DatabaseService } from '../../database/database.service';
import { AuditLogService } from '../audit/audit-log.service';
import { PasswordHashService } from '../auth/services/password-hash.service';
import { TokenService } from '../auth/services/token.service';
import {
  normalizeEmail,
  normalizeEthiopianPhone,
} from '../auth/utils/identifier.util';
import {
  toStaffAccountDto,
  type CreateStaffDto,
  type ListStaffQueryDto,
  type StaffAccountDto,
  type UpdateStaffDto,
} from './dto/staff.dto';

/**
 * Manages Operator Staff accounts and immediate refresh-token revocation (FR-015..FR-018, BR-005).
 */
@Injectable()
export class StaffService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly passwordHashService: PasswordHashService,
    private readonly tokenService: TokenService,
    private readonly auditLogService: AuditLogService,
  ) {}

  /**
   * Creates an active OPERATOR_STAFF account bound strictly to the manager's operatorId (FR-015).
   */
  async createStaff(
    operatorId: string,
    managerId: string,
    dto: CreateStaffDto,
    ipAddress?: string | null,
  ): Promise<StaffAccountDto> {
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
            operator_id: operatorId,
            full_name: fullName,
            email,
            phone_number: phone,
            password_hash: passwordHash,
            role: 'OPERATOR_STAFF',
            status: 'ACTIVE',
            preferred_language: 'en',
          })
          .returningAll()
          .executeTakeFirstOrThrow();

        await this.auditLogService.record(
          {
            actorId: managerId,
            actorRole: 'OPERATOR_MANAGER',
            operatorId,
            actionType: 'STAFF_CREATED',
            targetEntityType: 'User',
            targetEntityId: inserted.id,
            ipAddress,
            metadata: { fullName },
          },
          trx,
        );

        return toStaffAccountDto(inserted);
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
   * Lists Operator Staff accounts belonging exclusively to the manager's operatorId (FR-016).
   */
  async listStaff(
    operatorId: string,
    query: ListStaffQueryDto,
  ): Promise<{ data: StaffAccountDto[]; pagination: PaginationMeta }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    let countQuery = this.databaseService.db
      .selectFrom('users')
      .select((eb) => eb.fn.count<string>('id').as('total'))
      .where('operator_id', '=', operatorId)
      .where('role', '=', 'OPERATOR_STAFF');

    let rowsQuery = this.databaseService.db
      .selectFrom('users')
      .selectAll()
      .where('operator_id', '=', operatorId)
      .where('role', '=', 'OPERATOR_STAFF');

    if (query.status) {
      countQuery = countQuery.where('status', '=', query.status);
      rowsQuery = rowsQuery.where('status', '=', query.status);
    }

    const [countRow, rows] = await Promise.all([
      countQuery.executeTakeFirstOrThrow(),
      rowsQuery
        .orderBy('created_at_utc', 'desc')
        .limit(limit)
        .offset(offset)
        .execute(),
    ]);

    return {
      data: rows.map(toStaffAccountDto),
      pagination: buildPaginationMeta(page, limit, Number(countRow.total)),
    };
  }

  /**
   * Updates or deactivates/reactivates tenant-owned Operator Staff; deactivation revokes tokens immediately (FR-018).
   */
  async updateStaff(
    operatorId: string,
    managerId: string,
    staffId: string,
    dto: UpdateStaffDto,
    ipAddress?: string | null,
  ): Promise<StaffAccountDto> {
    if (
      dto.fullName === undefined &&
      dto.phone === undefined &&
      dto.status === undefined
    ) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'At least one staff field must be provided for update.',
      );
    }

    try {
      return await this.databaseService.withTransaction(async (trx) => {
        const existing = await trx
          .selectFrom('users')
          .selectAll()
          .where('id', '=', staffId)
          .where('operator_id', '=', operatorId)
          .where('role', '=', 'OPERATOR_STAFF')
          .forUpdate()
          .executeTakeFirst();

        if (!existing) {
          throw new DomainException(
            HttpStatus.NOT_FOUND,
            'STAFF_NOT_FOUND',
            'Operator staff account not found.',
          );
        }

        const nextPhone =
          dto.phone !== undefined
            ? normalizeEthiopianPhone(dto.phone)
            : existing.phone_number;

        if (nextPhone && nextPhone !== existing.phone_number) {
          const phoneCollision = await trx
            .selectFrom('users')
            .select('id')
            .where('phone_number', '=', nextPhone)
            .where('id', '!=', staffId)
            .executeTakeFirst();
          if (phoneCollision) {
            throw new DomainException(
              HttpStatus.CONFLICT,
              'ACCOUNT_EXISTS',
              'Another account already uses this phone number.',
            );
          }
        }

        const nextStatus = dto.status ?? existing.status;

        const updated = await trx
          .updateTable('users')
          .set({
            full_name: dto.fullName?.trim() ?? existing.full_name,
            phone_number: nextPhone,
            status: nextStatus,
            updated_at_utc: new Date(),
          })
          .where('id', '=', staffId)
          .where('operator_id', '=', operatorId)
          .returningAll()
          .executeTakeFirstOrThrow();

        const deactivated =
          existing.status !== 'INACTIVE' && nextStatus === 'INACTIVE';

        if (deactivated) {
          await this.tokenService.revokeAllForUser(staffId, trx);
        }

        await this.auditLogService.record(
          {
            actorId: managerId,
            actorRole: 'OPERATOR_MANAGER',
            operatorId,
            actionType: deactivated ? 'STAFF_DEACTIVATED' : 'STAFF_UPDATED',
            targetEntityType: 'User',
            targetEntityId: staffId,
            ipAddress,
            metadata: {
              previousStatus: existing.status,
              newStatus: nextStatus,
            },
          },
          trx,
        );

        return toStaffAccountDto(updated);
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
