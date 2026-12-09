import { HttpStatus, Injectable } from '@nestjs/common';
import {
  buildPaginationMeta,
  type PaginationMeta,
} from '../../common/dto/pagination-query.dto';
import { DomainException } from '../../common/exceptions/domain.exception';
import { eatDateRangeToUtc } from '../../common/utils/eat-time.util';
import { DatabaseService } from '../../database/database.service';
import type {
  AuditLogEntryDto,
  ListAuditLogsQueryDto,
} from './dto/admin-audit.dto';

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Read-only query service over the append-only `audit_logs` ledger (`FR-099`..`FR-102`).
 */
@Injectable()
export class AdminAuditService {
  constructor(private readonly databaseService: DatabaseService) {}

  /**
   * Filters immutable audit entries by timestamp range, actor, operator tenant, and action type.
   */
  async listAuditLogs(
    query: ListAuditLogsQueryDto,
  ): Promise<{ data: AuditLogEntryDto[]; pagination: PaginationMeta }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    let fromUtc: Date | null = null;
    let toUtcExclusive: Date | null = null;
    let toUtcInclusive: Date | null = null;

    if (query.fromDate) {
      fromUtc = DATE_ONLY_REGEX.test(query.fromDate)
        ? eatDateRangeToUtc(query.fromDate).startUtc
        : new Date(query.fromDate);
    }

    if (query.toDate) {
      if (DATE_ONLY_REGEX.test(query.toDate)) {
        toUtcExclusive = eatDateRangeToUtc(query.toDate).endUtc;
      } else {
        toUtcInclusive = new Date(query.toDate);
      }
    }

    const effectiveTo = toUtcExclusive ?? toUtcInclusive;
    if (fromUtc && effectiveTo && fromUtc.getTime() > effectiveTo.getTime()) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'INVALID_DATE_RANGE',
        'fromDate must be earlier than or equal to toDate.',
      );
    }

    let countQuery = this.databaseService.db
      .selectFrom('audit_logs')
      .select((eb) => eb.fn.count<string>('id').as('total'));

    let rowsQuery = this.databaseService.db
      .selectFrom('audit_logs')
      .selectAll();

    if (fromUtc) {
      countQuery = countQuery.where('created_at_utc', '>=', fromUtc);
      rowsQuery = rowsQuery.where('created_at_utc', '>=', fromUtc);
    }

    if (toUtcExclusive) {
      countQuery = countQuery.where('created_at_utc', '<', toUtcExclusive);
      rowsQuery = rowsQuery.where('created_at_utc', '<', toUtcExclusive);
    } else if (toUtcInclusive) {
      countQuery = countQuery.where('created_at_utc', '<=', toUtcInclusive);
      rowsQuery = rowsQuery.where('created_at_utc', '<=', toUtcInclusive);
    }

    if (query.actorId) {
      countQuery = countQuery.where('actor_id', '=', query.actorId);
      rowsQuery = rowsQuery.where('actor_id', '=', query.actorId);
    }

    if (query.operatorId) {
      countQuery = countQuery.where('operator_id', '=', query.operatorId);
      rowsQuery = rowsQuery.where('operator_id', '=', query.operatorId);
    }

    if (query.actionType?.trim()) {
      const action = query.actionType.trim();
      countQuery = countQuery.where('action_type', '=', action);
      rowsQuery = rowsQuery.where('action_type', '=', action);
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
      data: rows.map((row) => ({
        id: row.id,
        actorId: row.actor_id,
        actorRole: row.actor_role,
        operatorId: row.operator_id,
        actionType: row.action_type,
        targetEntityType: row.target_entity_type,
        targetEntityId: row.target_entity_id,
        ipAddress: row.ip_address,
        metadata: row.change_metadata ?? {},
        timestampUtc:
          row.created_at_utc instanceof Date
            ? row.created_at_utc.toISOString()
            : new Date(row.created_at_utc).toISOString(),
      })),
      pagination: buildPaginationMeta(page, limit, Number(countRow.total)),
    };
  }
}
