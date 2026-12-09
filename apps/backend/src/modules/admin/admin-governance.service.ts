import { HttpStatus, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import {
  buildPaginationMeta,
  type PaginationMeta,
} from '../../common/dto/pagination-query.dto';
import { DomainException } from '../../common/exceptions/domain.exception';
import {
  currentEatDateString,
  eatDateRangeToUtc,
} from '../../common/utils/eat-time.util';
import { DatabaseService } from '../../database/database.service';
import { AuditLogService } from '../audit/audit-log.service';
import { TokenService } from '../auth/services/token.service';
import {
  toRefundRecordDto,
  type RefundRecordDto,
} from '../refunds/utils/refund.mapper';
import type {
  AdminDashboardOverviewDto,
  AdminPassengerProfileDto,
  AdminTransactionRecordDto,
  ListAdminPassengersQueryDto,
  ListAdminTransactionsQueryDto,
  UpdatePassengerStatusDto,
} from './dto/admin-governance.dto';

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function escapeIlikePattern(raw: string): string {
  return raw.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
}

/**
 * Provides System Administrator KPI dashboard counts, passenger moderation (`FR-009`),
 * and cross-operator payment/refund monitoring (`FR-095`, `FR-096`).
 */
@Injectable()
export class AdminGovernanceService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly tokenService: TokenService,
    private readonly auditLogService: AuditLogService,
  ) {}

  /**
   * Computes live platform KPI counts across operators, daily EAT trips, payment reconciliations, and offline sync conflicts (`FR-095`).
   */
  async getDashboardOverview(): Promise<AdminDashboardOverviewDto> {
    const todayEat = currentEatDateString(new Date());
    const { startUtc, endUtc } = eatDateRangeToUtc(todayEat);

    const [
      pendingOpsRow,
      activeOpsRow,
      todayTripsRow,
      reconciliationRow,
      conflictsRow,
    ] = await Promise.all([
      this.databaseService.db
        .selectFrom('operators')
        .select((eb) => eb.fn.count<string>('id').as('total'))
        .where('status', '=', 'PENDING_APPROVAL')
        .executeTakeFirstOrThrow(),
      this.databaseService.db
        .selectFrom('operators')
        .select((eb) => eb.fn.count<string>('id').as('total'))
        .where('status', '=', 'APPROVED')
        .executeTakeFirstOrThrow(),
      this.databaseService.db
        .selectFrom('trips')
        .select((eb) => eb.fn.count<string>('id').as('total'))
        .where('status', '=', 'PUBLISHED')
        .where('departure_time_utc', '>=', startUtc)
        .where('departure_time_utc', '<', endUtc)
        .executeTakeFirstOrThrow(),
      this.databaseService.db
        .selectFrom('payment_transactions')
        .select((eb) => eb.fn.count<string>('id').as('total'))
        .where('status', '=', 'RECONCILIATION_REQUIRED')
        .executeTakeFirstOrThrow(),
      this.databaseService.db
        .selectFrom('sync_conflict_records')
        .select((eb) => eb.fn.count<string>('id').as('total'))
        .where('is_resolved', '=', false)
        .executeTakeFirstOrThrow(),
    ]);

    return {
      pendingOperatorApprovals: Number(pendingOpsRow.total),
      activeOperators: Number(activeOpsRow.total),
      todayPublishedTrips: Number(todayTripsRow.total),
      reconciliationRequiredCount: Number(reconciliationRow.total),
      openSyncConflictsCount: Number(conflictsRow.total),
    };
  }

  /**
   * Searches and filters registered passenger accounts (`FR-009`).
   */
  async listPassengers(
    query: ListAdminPassengersQueryDto,
  ): Promise<{ data: AdminPassengerProfileDto[]; pagination: PaginationMeta }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;
    const search = query.query?.trim() ?? '';

    let countQuery = this.databaseService.db
      .selectFrom('users as u')
      .select((eb) => eb.fn.count<string>('u.id').as('total'))
      .where('u.role', '=', 'PASSENGER');

    let rowsQuery = this.databaseService.db
      .selectFrom('users as u')
      .leftJoin('passenger_profiles as pp', 'pp.user_id', 'u.id')
      .select([
        'u.id',
        'u.full_name',
        'u.email',
        'u.phone_number',
        'u.preferred_language',
        'u.status',
        'pp.notify_via_push',
        'pp.notify_via_email',
      ])
      .where('u.role', '=', 'PASSENGER');

    if (query.status) {
      countQuery = countQuery.where('u.status', '=', query.status);
      rowsQuery = rowsQuery.where('u.status', '=', query.status);
    }

    if (search.length > 0) {
      const pattern = `%${escapeIlikePattern(search)}%`;
      countQuery = countQuery.where((eb) =>
        eb.or([
          eb('u.full_name', 'ilike', pattern),
          eb('u.email', 'ilike', pattern),
          eb('u.phone_number', 'ilike', pattern),
        ]),
      );
      rowsQuery = rowsQuery.where((eb) =>
        eb.or([
          eb('u.full_name', 'ilike', pattern),
          eb('u.email', 'ilike', pattern),
          eb('u.phone_number', 'ilike', pattern),
        ]),
      );
    }

    const [countRow, rows] = await Promise.all([
      countQuery.executeTakeFirstOrThrow(),
      rowsQuery
        .orderBy('u.created_at_utc', 'desc')
        .limit(limit)
        .offset(offset)
        .execute(),
    ]);

    return {
      data: rows.map((row) => ({
        id: row.id,
        fullName: row.full_name,
        email: row.email,
        phone: row.phone_number,
        preferredLanguage: row.preferred_language,
        status: row.status,
        pushEnabled: row.notify_via_push ?? true,
        emailNotificationsEnabled: row.notify_via_email ?? true,
      })),
      pagination: buildPaginationMeta(page, limit, Number(countRow.total)),
    };
  }

  /**
   * Suspends or reactivates a passenger account atomically, revoking refresh tokens on suspension (`FR-009`, `FR-099`).
   */
  async updatePassengerStatus(
    adminId: string,
    passengerId: string,
    dto: UpdatePassengerStatusDto,
    ipAddress?: string | null,
  ): Promise<AdminPassengerProfileDto> {
    const cleanReason = dto.reason.trim();
    if (cleanReason.length < 5) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'reason must contain at least 5 non-whitespace characters.',
      );
    }

    return this.databaseService.withTransaction(async (trx) => {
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
          'PASSENGER_NOT_FOUND',
          'Passenger account not found.',
        );
      }

      const now = new Date();
      const updatedUser = await trx
        .updateTable('users')
        .set({
          status: dto.status,
          updated_at_utc: now,
        })
        .where('id', '=', passengerId)
        .returningAll()
        .executeTakeFirstOrThrow();

      if (dto.status === 'SUSPENDED') {
        await this.tokenService.revokeAllForUser(passengerId, trx);
      }

      await this.auditLogService.record(
        {
          actorId: adminId,
          actorRole: 'SYSTEM_ADMIN',
          actionType: 'PASSENGER_STATUS_UPDATED',
          targetEntityType: 'User',
          targetEntityId: passengerId,
          ipAddress,
          metadata: {
            previousStatus: user.status,
            newStatus: dto.status,
            reason: cleanReason,
          },
        },
        trx,
      );

      const profile = await trx
        .selectFrom('passenger_profiles')
        .select(['notify_via_push', 'notify_via_email'])
        .where('user_id', '=', passengerId)
        .executeTakeFirst();

      return {
        id: updatedUser.id,
        fullName: updatedUser.full_name,
        email: updatedUser.email,
        phone: updatedUser.phone_number,
        preferredLanguage: updatedUser.preferred_language,
        status: updatedUser.status,
        pushEnabled: profile?.notify_via_push ?? true,
        emailNotificationsEnabled: profile?.notify_via_email ?? true,
      };
    });
  }

  /**
   * Lists cross-operator payment transactions and associated refund records for admin reconciliation (`FR-096`).
   */
  async listTransactions(
    query: ListAdminTransactionsQueryDto,
  ): Promise<{ data: AdminTransactionRecordDto[]; pagination: PaginationMeta }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    let countQuery = this.databaseService.db
      .selectFrom('payment_transactions as p')
      .select((eb) => eb.fn.count<string>('p.id').as('total'));

    let rowsQuery = this.databaseService.db
      .selectFrom('payment_transactions as p')
      .innerJoin('bookings as b', 'b.id', 'p.booking_id')
      .select([
        'p.id as payment_id',
        'p.merchant_tx_ref',
        'p.booking_id',
        'p.operator_id',
        'p.status as payment_status',
        'b.status as booking_status',
        'p.amount_etb',
        'p.currency',
        'p.verified_at_utc',
        'p.initiated_at_utc',
      ]);

    if (query.status) {
      countQuery = countQuery.where('p.status', '=', query.status);
      rowsQuery = rowsQuery.where('p.status', '=', query.status);
    }

    if (query.operatorId) {
      countQuery = countQuery.where('p.operator_id', '=', query.operatorId);
      rowsQuery = rowsQuery.where('p.operator_id', '=', query.operatorId);
    }

    const [countRow, rows] = await Promise.all([
      countQuery.executeTakeFirstOrThrow(),
      rowsQuery
        .orderBy(sql`COALESCE(p.verified_at_utc, p.initiated_at_utc)`, 'desc')
        .limit(limit)
        .offset(offset)
        .execute(),
    ]);

    const paymentIds = rows.map((row) => row.payment_id);
    const refundsByPayment = new Map<string, RefundRecordDto[]>();
    if (paymentIds.length > 0) {
      const refundRows = await this.databaseService.db
        .selectFrom('refund_transactions')
        .selectAll()
        .where('payment_id', 'in', paymentIds)
        .orderBy('created_at_utc', 'desc')
        .execute();

      for (const refund of refundRows) {
        const list = refundsByPayment.get(refund.payment_id) ?? [];
        list.push(toRefundRecordDto(refund));
        refundsByPayment.set(refund.payment_id, list);
      }
    }

    return {
      data: rows.map((row) => ({
        paymentId: row.payment_id,
        txRef: row.merchant_tx_ref,
        bookingId: row.booking_id,
        operatorId: row.operator_id,
        paymentStatus: row.payment_status,
        bookingStatus: row.booking_status,
        amountEtb: Number(row.amount_etb),
        currency: 'ETB',
        verifiedAtUtc: row.verified_at_utc ? toIsoString(row.verified_at_utc) : null,
        createdAtUtc: toIsoString(row.initiated_at_utc),
        refunds: refundsByPayment.get(row.payment_id) ?? [],
      })),
      pagination: buildPaginationMeta(page, limit, Number(countRow.total)),
    };
  }
}
