import { HttpStatus, Injectable } from '@nestjs/common';
import { DomainException } from '../../common/exceptions/domain.exception';
import { isPgUniqueViolation } from '../../common/utils/pg-errors.util';
import { DatabaseService } from '../../database/database.service';
import { AuditLogService } from '../audit/audit-log.service';
import { PasswordHashService } from '../auth/services/password-hash.service';
import {
  normalizeEmail,
  normalizeEthiopianContactPhone,
} from '../auth/utils/identifier.util';
import {
  toOperatorProfileDto,
  type OperatorProfileDto,
  type RegisterOperatorDto,
  type UpdateOperatorProfileDto,
} from './dto/operators.dto';

/**
 * Handles prospective operator onboarding and tenant-scoped company profile management (FR-010, FR-012).
 */
@Injectable()
export class OperatorsService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly passwordHashService: PasswordHashService,
    private readonly auditLogService: AuditLogService,
  ) {}

  /**
   * Registers a prospective operator in PENDING_APPROVAL state alongside a dormant manager account (BR-004, SD-18).
   */
  async registerOperator(
    dto: RegisterOperatorDto,
    ipAddress?: string | null,
  ): Promise<OperatorProfileDto> {
    const legalName = dto.legalName.trim();
    const licenseNumber = dto.licenseNumber.trim();
    const contactEmail = normalizeEmail(dto.contactEmail);
    const contactPhone = normalizeEthiopianContactPhone(dto.contactPhone);
    const headquartersAddress = dto.headquartersAddress?.trim() || null;
    const managerEmail = normalizeEmail(dto.managerEmail);
    const managerFullName = dto.managerFullName.trim();
    const passwordHash = await this.passwordHashService.hash(
      dto.managerPassword,
    );

    try {
      return await this.databaseService.withTransaction(async (trx) => {
        const existingOperator = await trx
          .selectFrom('operators')
          .select('id')
          .where((eb) =>
            eb.or([
              eb('legal_name', '=', legalName),
              eb('license_number', '=', licenseNumber),
            ]),
          )
          .executeTakeFirst();

        if (existingOperator) {
          throw new DomainException(
            HttpStatus.CONFLICT,
            'OPERATOR_EXISTS',
            'An operator with this legal name or license number already exists.',
          );
        }

        const existingManager = await trx
          .selectFrom('users')
          .select('id')
          .where('email', '=', managerEmail)
          .executeTakeFirst();

        if (existingManager) {
          throw new DomainException(
            HttpStatus.CONFLICT,
            'ACCOUNT_EXISTS',
            'A user account with this manager email already exists.',
          );
        }

        const operator = await trx
          .insertInto('operators')
          .values({
            legal_name: legalName,
            license_number: licenseNumber,
            contact_email: contactEmail,
            contact_phone: contactPhone,
            headquarters_address: headquartersAddress,
            status: 'PENDING_APPROVAL',
          })
          .returningAll()
          .executeTakeFirstOrThrow();

        const managerUser = await trx
          .insertInto('users')
          .values({
            operator_id: operator.id,
            full_name: managerFullName,
            email: managerEmail,
            phone_number: null,
            password_hash: passwordHash,
            role: 'OPERATOR_MANAGER',
            status: 'PENDING_VERIFICATION',
            preferred_language: 'en',
          })
          .returning(['id'])
          .executeTakeFirstOrThrow();

        await this.auditLogService.record(
          {
            actorId: managerUser.id,
            actorRole: 'OPERATOR_MANAGER',
            operatorId: operator.id,
            actionType: 'OPERATOR_REGISTERED',
            targetEntityType: 'Operator',
            targetEntityId: operator.id,
            ipAddress,
            metadata: { legalName, licenseNumber },
          },
          trx,
        );

        return toOperatorProfileDto(operator);
      });
    } catch (error) {
      if (isPgUniqueViolation(error, 'users_email_key')) {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'ACCOUNT_EXISTS',
          'A user account with this manager email already exists.',
        );
      }
      if (isPgUniqueViolation(error)) {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'OPERATOR_EXISTS',
          'An operator with this legal name or license number already exists.',
        );
      }
      throw error;
    }
  }

  /**
   * Returns the operator profile scoped strictly to the verified JWT operatorId (FR-012, BR-005).
   */
  async getOwnProfile(operatorId: string): Promise<OperatorProfileDto> {
    const row = await this.databaseService.db
      .selectFrom('operators')
      .selectAll()
      .where('id', '=', operatorId)
      .executeTakeFirst();

    if (!row) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'OPERATOR_NOT_FOUND',
        'Operator profile not found.',
      );
    }

    return toOperatorProfileDto(row);
  }

  /**
   * Updates operator contact details scoped strictly to the verified JWT operatorId (FR-012, FR-014).
   */
  async updateOwnProfile(
    operatorId: string,
    actorUserId: string,
    dto: UpdateOperatorProfileDto,
    ipAddress?: string | null,
  ): Promise<OperatorProfileDto> {
    if (
      dto.contactEmail === undefined &&
      dto.contactPhone === undefined &&
      dto.headquartersAddress === undefined
    ) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'At least one operator profile field must be provided for update.',
      );
    }

    return this.databaseService.withTransaction(async (trx) => {
      const existing = await trx
        .selectFrom('operators')
        .selectAll()
        .where('id', '=', operatorId)
        .forUpdate()
        .executeTakeFirst();

      if (!existing) {
        throw new DomainException(
          HttpStatus.NOT_FOUND,
          'OPERATOR_NOT_FOUND',
          'Operator profile not found.',
        );
      }

      const updated = await trx
        .updateTable('operators')
        .set({
          contact_email:
            dto.contactEmail !== undefined
              ? normalizeEmail(dto.contactEmail)
              : existing.contact_email,
          contact_phone:
            dto.contactPhone !== undefined
              ? normalizeEthiopianContactPhone(dto.contactPhone)
              : existing.contact_phone,
          headquarters_address:
            dto.headquartersAddress !== undefined
              ? dto.headquartersAddress.trim() || null
              : existing.headquarters_address,
          updated_at_utc: new Date(),
        })
        .where('id', '=', operatorId)
        .returningAll()
        .executeTakeFirstOrThrow();

      await this.auditLogService.record(
        {
          actorId: actorUserId,
          actorRole: 'OPERATOR_MANAGER',
          operatorId,
          actionType: 'OPERATOR_PROFILE_UPDATED',
          targetEntityType: 'Operator',
          targetEntityId: operatorId,
          ipAddress,
        },
        trx,
      );

      return toOperatorProfileDto(updated);
    });
  }
}
