import { HttpStatus, Injectable } from '@nestjs/common';
import type { Kysely, Selectable, Transaction } from 'kysely';
import type { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import {
  buildPaginationMeta,
  type PaginationMeta,
} from '../../common/dto/pagination-query.dto';
import { DomainException } from '../../common/exceptions/domain.exception';
import { DatabaseService } from '../../database/database.service';
import type {
  ConflictType,
  Database,
  OfflineSyncStatus,
  SyncConflictRecordsTable,
} from '../../database/database.types';
import { AuditLogService } from '../audit/audit-log.service';
import { NotificationQueueService } from '../notifications/notification-queue.service';
import type {
  ListSyncConflictsQueryDto,
  OfflineBatchSyncItemStatus,
  OfflineSyncBatchDto,
  OfflineSyncBatchResponseDto,
  OfflineSyncLogItemDto,
  OfflineSyncResultItemDto,
  ResolveConflictDto,
  SyncConflictRecordDto,
} from './dto/verification.dto';
import { assertVerifierCanAccessTrip } from './utils/trip-access.util';

/**
 * Implements per-record idempotent offline verification synchronization (`SD-14`, `NFR-012`),
 * non-destructive `DUPLICATE_CONFLICT` / `CANCELLED_CONFLICT` preservation (`NFR-031`, `BR-065`),
 * and tenant-scoped Operator Manager conflict closure (`SD-15`, `OD-008`).
 */
@Injectable()
export class OfflineSyncService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly notificationQueueService: NotificationQueueService,
    private readonly auditLogService: AuditLogService,
  ) {}

  async uploadOfflineBatch(
    user: AuthenticatedUser,
    dto: OfflineSyncBatchDto,
    ipAddress?: string | null,
  ): Promise<OfflineSyncBatchResponseDto> {
    if (!user.operatorId) {
      throw new DomainException(
        HttpStatus.FORBIDDEN,
        'CROSS_TENANT_ACCESS',
        'Verifier must belong to an operator organization.',
      );
    }

    const results: OfflineSyncResultItemDto[] = [];

    // Process each record inside its own ACID transaction (`SD-14`) so one conflict
    // never blocks valid scans in the same batch and 10x replays remain strictly idempotent.
    for (const log of dto.logs) {
      const result = await this.processSingleOfflineLog(
        user,
        dto.deviceId,
        log,
        ipAddress,
      );
      results.push(result);
    }

    const conflictCount = results.filter(
      (r) =>
        r.syncStatus === 'DUPLICATE_CONFLICT' ||
        r.syncStatus === 'CANCELLED_CONFLICT',
    ).length;

    return {
      processedCount: results.length,
      conflictCount,
      results,
    };
  }

  async listSyncConflicts(
    operatorId: string,
    query: ListSyncConflictsQueryDto,
  ): Promise<{ data: SyncConflictRecordDto[]; pagination: PaginationMeta }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    let countQuery = this.databaseService.db
      .selectFrom('sync_conflict_records')
      .select((eb) => eb.fn.count<string>('id').as('total'))
      .where('operator_id', '=', operatorId);

    let rowsQuery = this.databaseService.db
      .selectFrom('sync_conflict_records')
      .selectAll()
      .where('operator_id', '=', operatorId);

    if (query.status === 'OPEN') {
      countQuery = countQuery.where('is_resolved', '=', false);
      rowsQuery = rowsQuery.where('is_resolved', '=', false);
    } else if (query.status === 'RESOLVED') {
      countQuery = countQuery.where('is_resolved', '=', true);
      rowsQuery = rowsQuery.where('is_resolved', '=', true);
    }

    const [countRow, conflictRows] = await Promise.all([
      countQuery.executeTakeFirstOrThrow(),
      rowsQuery
        .orderBy('is_resolved', 'asc')
        .orderBy('created_at_utc', 'desc')
        .limit(limit)
        .offset(offset)
        .execute(),
    ]);

    const data = await this.hydrateSyncConflictDtos(
      this.databaseService.db,
      conflictRows,
    );

    return {
      data,
      pagination: buildPaginationMeta(page, limit, Number(countRow.total)),
    };
  }

  async resolveConflict(
    operatorId: string,
    managerId: string,
    conflictId: string,
    dto: ResolveConflictDto,
    ipAddress?: string | null,
  ): Promise<SyncConflictRecordDto> {
    const cleanNote = dto.resolutionNote.trim();
    if (cleanNote.length < 5) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'resolutionNote must contain at least 5 non-whitespace characters.',
      );
    }

    return this.databaseService.withTransaction(async (trx) => {
      const existing = await trx
        .selectFrom('sync_conflict_records')
        .selectAll()
        .where('id', '=', conflictId)
        .where('operator_id', '=', operatorId)
        .forUpdate()
        .executeTakeFirst();

      if (!existing) {
        throw new DomainException(
          HttpStatus.NOT_FOUND,
          'CONFLICT_NOT_FOUND',
          'Sync conflict record not found.',
        );
      }

      if (existing.is_resolved) {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'CONFLICT_ALREADY_RESOLVED',
          'This synchronization conflict has already been resolved.',
        );
      }

      const now = new Date();
      const updated = await trx
        .updateTable('sync_conflict_records')
        .set({
          is_resolved: true,
          resolution_outcome: dto.resolutionOutcome,
          resolution_note: cleanNote,
          resolved_by_manager_id: managerId,
          resolved_at_utc: now,
        })
        .where('id', '=', existing.id)
        .returningAll()
        .executeTakeFirstOrThrow();

      await trx
        .updateTable('offline_verification_records')
        .set({ sync_status: 'RESOLVED' })
        .where('log_uuid', '=', existing.offline_log_uuid)
        .execute();

      await this.auditLogService.record(
        {
          actorId: managerId,
          actorRole: 'OPERATOR_MANAGER',
          operatorId,
          actionType: 'SYNC_CONFLICT_RESOLVED',
          targetEntityType: 'SyncConflictRecord',
          targetEntityId: existing.id,
          ipAddress,
          metadata: {
            conflictType: existing.conflict_type,
            ticketId: existing.ticket_id,
            resolutionOutcome: dto.resolutionOutcome,
            resolutionNote: cleanNote,
          },
        },
        trx,
      );

      const [hydrated] = await this.hydrateSyncConflictDtos(trx, [updated]);
      return hydrated!;
    });
  }

  private async processSingleOfflineLog(
    user: AuthenticatedUser,
    deviceId: string,
    item: OfflineSyncLogItemDto,
    ipAddress?: string | null,
  ): Promise<OfflineSyncResultItemDto> {
    const scannedAt = new Date(item.scannedAtUtc);
    if (Number.isNaN(scannedAt.getTime())) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        `Invalid scannedAtUtc for clientLogUuid ${item.clientLogUuid}.`,
      );
    }

    return this.databaseService.withTransaction(async (trx) => {
      const now = new Date();
      const existingRecord = await trx
        .selectFrom('offline_verification_records')
        .select(['log_uuid', 'operator_id', 'sync_status'])
        .where('log_uuid', '=', item.clientLogUuid)
        .forUpdate()
        .executeTakeFirst();

      if (existingRecord) {
        if (existingRecord.operator_id !== user.operatorId) {
          throw new DomainException(
            HttpStatus.FORBIDDEN,
            'CROSS_TENANT_ACCESS',
            'Offline log UUID belongs to another operator organization.',
          );
        }

        const existingConflict = await trx
          .selectFrom('sync_conflict_records')
          .select('id')
          .where('offline_log_uuid', '=', existingRecord.log_uuid)
          .executeTakeFirst();

        return {
          clientLogUuid: item.clientLogUuid,
          syncStatus: this.mapSyncStatusToBatchResult(
            existingRecord.sync_status,
          ),
          conflictId: existingConflict?.id ?? null,
        };
      }

      const trip = await assertVerifierCanAccessTrip(trx, user, item.tripId, {
        crossTenantStatus: HttpStatus.FORBIDDEN,
      });

      const cleanCode = item.ticketId.trim().slice(0, 64);

      if (item.outcome !== 'VALID_OFFLINE') {
        const ownTicket = await trx
          .selectFrom('electronic_tickets')
          .select('id')
          .where('ticket_code', '=', cleanCode)
          .where('operator_id', '=', trip.operator_id)
          .executeTakeFirst();

        await trx
          .insertInto('offline_verification_records')
          .values({
            log_uuid: item.clientLogUuid,
            ticket_id: ownTicket?.id ?? null,
            raw_ticket_code: cleanCode,
            trip_id: trip.id,
            operator_id: trip.operator_id,
            staff_user_id: user.sub,
            device_id: deviceId,
            local_outcome: item.outcome,
            scanned_at_utc: scannedAt,
            sync_status: 'SYNCED',
            synced_at_utc: now,
          })
          .execute();

        await trx
          .insertInto('ticket_verification_logs')
          .values({
            ticket_id: ownTicket?.id ?? null,
            raw_ticket_code: cleanCode,
            trip_id: trip.id,
            operator_id: trip.operator_id,
            verifier_user_id: user.sub,
            mode: 'OFFLINE_SYNC',
            outcome: item.outcome,
            device_id: deviceId,
            offline_log_uuid: item.clientLogUuid,
            scanned_at_utc: scannedAt,
            synced_at_utc: now,
          })
          .execute();

        return {
          clientLogUuid: item.clientLogUuid,
          syncStatus: 'SYNCED',
          conflictId: null,
        };
      }

      // VALID_OFFLINE scan: check central authoritative ticket under FOR UPDATE lock (`BR-064`, `BR-065`, `NFR-031`)
      const ticket = await trx
        .selectFrom('electronic_tickets')
        .selectAll()
        .where('ticket_code', '=', cleanCode)
        .forUpdate()
        .executeTakeFirst();

      if (
        !ticket ||
        ticket.operator_id !== trip.operator_id ||
        ticket.trip_id !== trip.id ||
        ticket.status === 'EXPIRED'
      ) {
        const outcome = !ticket
          ? 'NOT_FOUND'
          : ticket.operator_id !== trip.operator_id
            ? 'WRONG_OPERATOR'
            : ticket.trip_id !== trip.id
              ? 'WRONG_TRIP'
              : 'EXPIRED';

        const fkSafeTicketId =
          ticket && ticket.operator_id === trip.operator_id ? ticket.id : null;

        await trx
          .insertInto('offline_verification_records')
          .values({
            log_uuid: item.clientLogUuid,
            ticket_id: fkSafeTicketId,
            raw_ticket_code: cleanCode,
            trip_id: trip.id,
            operator_id: trip.operator_id,
            staff_user_id: user.sub,
            device_id: deviceId,
            local_outcome: item.outcome,
            scanned_at_utc: scannedAt,
            sync_status: 'REJECTED',
            synced_at_utc: now,
          })
          .execute();

        await trx
          .insertInto('ticket_verification_logs')
          .values({
            ticket_id: fkSafeTicketId,
            raw_ticket_code: cleanCode,
            trip_id: trip.id,
            operator_id: trip.operator_id,
            verifier_user_id: user.sub,
            mode: 'OFFLINE_SYNC',
            outcome,
            device_id: deviceId,
            offline_log_uuid: item.clientLogUuid,
            scanned_at_utc: scannedAt,
            synced_at_utc: now,
          })
          .execute();

        return {
          clientLogUuid: item.clientLogUuid,
          syncStatus: 'REJECTED',
          conflictId: null,
        };
      }

      if (ticket.status === 'USED' || ticket.status === 'CANCELLED') {
        const conflictType: ConflictType =
          ticket.status === 'USED'
            ? 'DUPLICATE_CONFLICT'
            : 'CANCELLED_CONFLICT';

        const primaryLog =
          ticket.status === 'USED'
            ? await trx
                .selectFrom('ticket_verification_logs')
                .select('id')
                .where('ticket_id', '=', ticket.id)
                .where('outcome', '=', 'VALID')
                .orderBy('scanned_at_utc', 'asc')
                .limit(1)
                .executeTakeFirst()
            : undefined;

        await trx
          .insertInto('offline_verification_records')
          .values({
            log_uuid: item.clientLogUuid,
            ticket_id: ticket.id,
            raw_ticket_code: ticket.ticket_code,
            trip_id: trip.id,
            operator_id: trip.operator_id,
            staff_user_id: user.sub,
            device_id: deviceId,
            local_outcome: item.outcome,
            scanned_at_utc: scannedAt,
            sync_status: conflictType,
            synced_at_utc: now,
          })
          .execute();

        await trx
          .insertInto('ticket_verification_logs')
          .values({
            ticket_id: ticket.id,
            raw_ticket_code: ticket.ticket_code,
            trip_id: trip.id,
            operator_id: trip.operator_id,
            verifier_user_id: user.sub,
            mode: 'OFFLINE_SYNC',
            outcome: conflictType,
            device_id: deviceId,
            offline_log_uuid: item.clientLogUuid,
            scanned_at_utc: scannedAt,
            synced_at_utc: now,
          })
          .execute();

        const insertedConflict = await trx
          .insertInto('sync_conflict_records')
          .values({
            operator_id: trip.operator_id,
            ticket_id: ticket.id,
            offline_log_uuid: item.clientLogUuid,
            primary_verification_log_id: primaryLog?.id ?? null,
            conflict_type: conflictType,
            conflicting_device_id: deviceId,
            conflicting_staff_id: user.sub,
            conflicting_scanned_at_utc: scannedAt,
            is_resolved: false,
          })
          .returning('id')
          .executeTakeFirstOrThrow();

        await this.notifyOperatorManagers(trx, {
          operatorId: trip.operator_id,
          conflictType,
          ticketCode: ticket.ticket_code,
          seatLabel: ticket.seat_label,
        });

        await this.auditLogService.record(
          {
            actorId: user.sub,
            actorRole: user.role,
            operatorId: trip.operator_id,
            actionType:
              conflictType === 'DUPLICATE_CONFLICT'
                ? 'OFFLINE_DUPLICATE_CONFLICT_DETECTED'
                : 'OFFLINE_CANCELLED_CONFLICT_DETECTED',
            targetEntityType: 'SyncConflictRecord',
            targetEntityId: insertedConflict.id,
            ipAddress,
            metadata: {
              ticketId: ticket.ticket_code,
              tripId: trip.id,
              deviceId,
              scannedAtUtc: scannedAt.toISOString(),
            },
          },
          trx,
        );

        return {
          clientLogUuid: item.clientLogUuid,
          syncStatus: conflictType,
          conflictId: insertedConflict.id,
        };
      }

      // Central ticket is ACTIVE: apply first offline scan cleanly (`USED` + `used_at_utc = scannedAt`)
      await trx
        .updateTable('electronic_tickets')
        .set({
          status: 'USED',
          used_at_utc: scannedAt,
          updated_at_utc: now,
        })
        .where('id', '=', ticket.id)
        .execute();

      await trx
        .insertInto('offline_verification_records')
        .values({
          log_uuid: item.clientLogUuid,
          ticket_id: ticket.id,
          raw_ticket_code: ticket.ticket_code,
          trip_id: trip.id,
          operator_id: trip.operator_id,
          staff_user_id: user.sub,
          device_id: deviceId,
          local_outcome: item.outcome,
          scanned_at_utc: scannedAt,
          sync_status: 'SYNCED',
          synced_at_utc: now,
        })
        .execute();

      await trx
        .insertInto('ticket_verification_logs')
        .values({
          ticket_id: ticket.id,
          raw_ticket_code: ticket.ticket_code,
          trip_id: trip.id,
          operator_id: trip.operator_id,
          verifier_user_id: user.sub,
          mode: 'OFFLINE_SYNC',
          outcome: 'VALID',
          device_id: deviceId,
          offline_log_uuid: item.clientLogUuid,
          scanned_at_utc: scannedAt,
          synced_at_utc: now,
        })
        .execute();

      return {
        clientLogUuid: item.clientLogUuid,
        syncStatus: 'SYNCED',
        conflictId: null,
      };
    });
  }

  private mapSyncStatusToBatchResult(
    status: OfflineSyncStatus,
  ): OfflineBatchSyncItemStatus {
    if (status === 'PENDING_SYNC') {
      return 'SYNCED';
    }
    return status;
  }

  private async notifyOperatorManagers(
    trx: Transaction<Database>,
    params: {
      operatorId: string;
      conflictType: ConflictType;
      ticketCode: string;
      seatLabel: string;
    },
  ): Promise<void> {
    const managers = await trx
      .selectFrom('users')
      .select('id')
      .where('operator_id', '=', params.operatorId)
      .where('role', '=', 'OPERATOR_MANAGER')
      .where('status', '=', 'ACTIVE')
      .execute();

    if (managers.length === 0) {
      return;
    }

    await this.notificationQueueService.enqueueForUsers(
      trx,
      managers.map((m) => ({
        userId: m.id,
        eventType: params.conflictType,
        titleEn: `Offline Boarding Conflict: ${params.conflictType}`,
        titleAm: `የኦፍላይን ቲኬት ግጭት (${params.conflictType})`,
        bodyEn: `Ticket ${params.ticketCode} (Seat ${params.seatLabel}) triggered ${params.conflictType} during offline sync and requires manager review.`,
        bodyAm: `ቲኬት ${params.ticketCode} (መቀመጫ ${params.seatLabel}) በማመሳሰል ጊዜ ${params.conflictType} ስላስከተለ የስራ አስኪያጅ ግምገማ ያስፈልገዋል።`,
      })),
    );
  }

  private async hydrateSyncConflictDtos(
    executor: Kysely<Database> | Transaction<Database>,
    rows: ReadonlyArray<Selectable<SyncConflictRecordsTable>>,
  ): Promise<SyncConflictRecordDto[]> {
    if (rows.length === 0) {
      return [];
    }

    const ticketIds = Array.from(new Set(rows.map((r) => r.ticket_id)));
    const primaryLogIds = Array.from(
      new Set(
        rows
          .map((r) => r.primary_verification_log_id)
          .filter((id): id is string => id !== null),
      ),
    );

    const [tickets, primaryLogs] = await Promise.all([
      executor
        .selectFrom('electronic_tickets')
        .select(['id', 'ticket_code', 'trip_id', 'traveler_name', 'seat_label'])
        .where('id', 'in', ticketIds)
        .execute(),
      primaryLogIds.length > 0
        ? executor
            .selectFrom('ticket_verification_logs')
            .select([
              'id',
              'mode',
              'device_id',
              'verifier_user_id',
              'scanned_at_utc',
              'synced_at_utc',
            ])
            .where('id', 'in', primaryLogIds)
            .execute()
        : Promise.resolve([]),
    ]);

    const ticketMap = new Map(tickets.map((t) => [t.id, t]));
    const primaryLogMap = new Map(primaryLogs.map((l) => [l.id, l]));

    return rows.map((row) => {
      const ticket = ticketMap.get(row.ticket_id);
      if (!ticket) {
        throw new Error(`Missing ticket ${row.ticket_id} for conflict ${row.id}`);
      }

      const primaryLog = row.primary_verification_log_id
        ? primaryLogMap.get(row.primary_verification_log_id)
        : undefined;

      return {
        id: row.id,
        conflictType: row.conflict_type,
        status: row.is_resolved ? 'RESOLVED' : 'OPEN',
        tripId: ticket.trip_id,
        ticketId: ticket.ticket_code,
        travelerName: ticket.traveler_name,
        seatLabel: ticket.seat_label,
        primaryScan: primaryLog
          ? {
              logId: primaryLog.id,
              mode: primaryLog.mode,
              deviceId: primaryLog.device_id,
              verifierUserId: primaryLog.verifier_user_id,
              scannedAtUtc: primaryLog.scanned_at_utc.toISOString(),
              syncedAtUtc: primaryLog.synced_at_utc
                ? primaryLog.synced_at_utc.toISOString()
                : null,
            }
          : null,
        conflictingScan: {
          offlineLogUuid: row.offline_log_uuid,
          deviceId: row.conflicting_device_id,
          staffId: row.conflicting_staff_id,
          scannedAtUtc: row.conflicting_scanned_at_utc.toISOString(),
        },
        resolutionOutcome: row.resolution_outcome,
        resolutionNote: row.resolution_note,
        resolvedAtUtc: row.resolved_at_utc
          ? row.resolved_at_utc.toISOString()
          : null,
      };
    });
  }
}
