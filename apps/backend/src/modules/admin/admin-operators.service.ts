import { HttpStatus, Injectable } from '@nestjs/common';
import {
  buildPaginationMeta,
  type PaginationMeta,
} from '../../common/dto/pagination-query.dto';
import { DomainException } from '../../common/exceptions/domain.exception';
import { DatabaseService } from '../../database/database.service';
import { AuditLogService } from '../audit/audit-log.service';
import { AuthMailService } from '../auth/services/auth-mail.service';
import {
  toOperatorProfileDto,
  type OperatorProfileDto,
} from '../operators/dto/operators.dto';
import type {
  ListAdminOperatorsQueryDto,
  OperatorReviewDto,
  UpdateOperatorStatusDto,
} from './dto/admin-operators.dto';

/**
 * Handles System Administrator governance over bus operator onboarding and lifecycle (FR-011, FR-013, SD-18).
 */
@Injectable()
export class AdminOperatorsService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly auditLogService: AuditLogService,
    private readonly authMailService: AuthMailService,
  ) {}

  /**
   * Lists and filters all bus operators by lifecycle status for administrators.
   */
  async listOperators(
    query: ListAdminOperatorsQueryDto,
  ): Promise<{ data: OperatorProfileDto[]; pagination: PaginationMeta }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    let countQuery = this.databaseService.db
      .selectFrom('operators')
      .select((eb) => eb.fn.count<string>('id').as('total'));
    let rowsQuery = this.databaseService.db
      .selectFrom('operators')
      .selectAll();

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
      data: rows.map(toOperatorProfileDto),
      pagination: buildPaginationMeta(page, limit, Number(countRow.total)),
    };
  }

  /**
   * Approves or rejects a pending bus operator atomically with FOR UPDATE locking (FR-011, SD-18).
   */
  async reviewOperator(
    operatorId: string,
    dto: OperatorReviewDto,
    adminId: string,
    ipAddress?: string | null,
  ): Promise<OperatorProfileDto> {
    const trimmedReason = dto.rejectionReason?.trim() ?? '';
    if (dto.decision === 'REJECT' && trimmedReason.length === 0) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'REJECTION_REASON_REQUIRED',
        'A non-empty rejectionReason is required when rejecting an operator.',
      );
    }

    const result = await this.databaseService.withTransaction(async (trx) => {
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
          'Operator not found.',
        );
      }

      if (existing.status !== 'PENDING_APPROVAL') {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'ALREADY_REVIEWED',
          'Operator application has already been reviewed.',
        );
      }

      const now = new Date();
      const nextStatus = dto.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';

      const updated = await trx
        .updateTable('operators')
        .set({
          status: nextStatus,
          rejection_reason: dto.decision === 'REJECT' ? trimmedReason : null,
          approved_by_admin_id: dto.decision === 'APPROVE' ? adminId : null,
          approved_at_utc: dto.decision === 'APPROVE' ? now : null,
          updated_at_utc: now,
        })
        .where('id', '=', operatorId)
        .returningAll()
        .executeTakeFirstOrThrow();

      await trx
        .updateTable('users')
        .set({
          status: dto.decision === 'APPROVE' ? 'ACTIVE' : 'INACTIVE',
          updated_at_utc: now,
        })
        .where('operator_id', '=', operatorId)
        .where('role', '=', 'OPERATOR_MANAGER')
        .where('status', '=', 'PENDING_VERIFICATION')
        .execute();

      await this.auditLogService.record(
        {
          actorId: adminId,
          actorRole: 'SYSTEM_ADMIN',
          operatorId,
          actionType:
            dto.decision === 'APPROVE'
              ? 'OPERATOR_APPROVED'
              : 'OPERATOR_REJECTED',
          targetEntityType: 'Operator',
          targetEntityId: operatorId,
          ipAddress,
          metadata:
            dto.decision === 'REJECT'
              ? { rejectionReason: trimmedReason }
              : { legalName: updated.legal_name },
        },
        trx,
      );

      return toOperatorProfileDto(updated);
    });

    await this.authMailService.sendOperatorDecisionEmail({
      toEmail: result.contactEmail,
      legalName: result.legalName,
      decision: dto.decision,
      ...(dto.decision === 'REJECT' ? { rejectionReason: trimmedReason } : {}),
    });

    return result;
  }

  /**
   * Suspends or reactivates an approved bus operator (FR-013, BR-008).
   */
  async updateOperatorStatus(
    operatorId: string,
    dto: UpdateOperatorStatusDto,
    adminId: string,
    ipAddress?: string | null,
  ): Promise<OperatorProfileDto> {
    const trimmedReason = dto.reason.trim();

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
          'Operator not found.',
        );
      }

      if (
        existing.status !== 'APPROVED' &&
        existing.status !== 'SUSPENDED'
      ) {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'INVALID_OPERATOR_STATUS_TRANSITION',
          'Only approved or suspended operators can transition operational status.',
        );
      }

      const updated = await trx
        .updateTable('operators')
        .set({
          status: dto.status,
          updated_at_utc: new Date(),
        })
        .where('id', '=', operatorId)
        .returningAll()
        .executeTakeFirstOrThrow();

      await this.auditLogService.record(
        {
          actorId: adminId,
          actorRole: 'SYSTEM_ADMIN',
          operatorId,
          actionType: 'OPERATOR_STATUS_UPDATED',
          targetEntityType: 'Operator',
          targetEntityId: operatorId,
          ipAddress,
          metadata: {
            previousStatus: existing.status,
            newStatus: dto.status,
            reason: trimmedReason,
          },
        },
        trx,
      );

      return toOperatorProfileDto(updated);
    });
  }
}
