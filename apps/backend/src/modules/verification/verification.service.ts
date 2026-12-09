import { createHash } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { Transaction } from 'kysely';
import type { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import { DomainException } from '../../common/exceptions/domain.exception';
import { DatabaseService } from '../../database/database.service';
import type { Database } from '../../database/database.types';
import { AuditLogService } from '../audit/audit-log.service';
import { TicketCryptoService } from '../tickets/ticket-crypto.service';
import type { TripSummaryDto } from '../trips/dto/trips.dto';
import { hydrateTripSummaries } from '../trips/utils/trip-summary.mapper';
import type {
  OfflineTripPackageDto,
  OfflineTripPackageTicketDto,
  VerifyTicketDto,
  VerifyTicketResponseDto,
} from './dto/verification.dto';
import { assertVerifierCanAccessTrip } from './utils/trip-access.util';

/**
 * Normalizes any raw QR payload or fallback ticket ID to fit `VARCHAR(64)` in verification logs.
 */
export function toBoundedRawTicketCode(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (trimmed.length <= 64) {
    return trimmed;
  }
  const digest = createHash('sha256').update(trimmed).digest('hex').slice(0, 16);
  return `RAW:${trimmed.slice(0, 40)}:${digest}`.slice(0, 64);
}

/**
 * Computes deterministic SHA-256 checksum over an offline manifest package (`offline_sync_packages.manifest_checksum`).
 */
export function computeManifestChecksum(payload: {
  tripId: string;
  operatorId: string;
  departureTimeUtc: string;
  tickets: ReadonlyArray<OfflineTripPackageTicketDto>;
}): string {
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

/**
 * Handles online QR/manual boarding verification (`SD-12`) and privacy-minimized offline
 * trip manifest downloads (`SD-13`, `NFR-033`).
 */
@Injectable()
export class VerificationService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly ticketCryptoService: TicketCryptoService,
    private readonly auditLogService: AuditLogService,
  ) {}

  /**
   * Lists trips eligible for boarding verification by the authenticated staff or manager (`FR-017`, `FR-070`).
   */
  async listAssignedTrips(
    user: AuthenticatedUser,
  ): Promise<{ data: TripSummaryDto[] }> {
    const operatorId = user.operatorId;
    if (!operatorId) {
      throw new DomainException(
        HttpStatus.FORBIDDEN,
        'CROSS_TENANT_ACCESS',
        'Verifier must belong to an operator organization.',
      );
    }

    const trips =
      user.role === 'OPERATOR_MANAGER'
        ? await this.databaseService.db
            .selectFrom('trips')
            .selectAll()
            .where('operator_id', '=', operatorId)
            .where('status', 'in', ['PUBLISHED', 'DEPARTED'])
            .orderBy('departure_time_utc', 'asc')
            .execute()
        : await this.databaseService.db
            .selectFrom('trips')
            .innerJoin(
              'staff_trip_assignments as sta',
              'sta.trip_id',
              'trips.id',
            )
            .selectAll('trips')
            .where('trips.operator_id', '=', operatorId)
            .where('trips.status', 'in', ['PUBLISHED', 'DEPARTED'])
            .where('sta.staff_user_id', '=', user.sub)
            .where('sta.operator_id', '=', operatorId)
            .where('sta.is_active', '=', true)
            .orderBy('trips.departure_time_utc', 'asc')
            .execute();

    const data = await hydrateTripSummaries(this.databaseService.db, trips);
    return { data };
  }

  /**
   * Validates a passenger QR payload or manual ticketId online (`FR-068`..`FR-073`, `BR-053`..`BR-057`),
   * atomically transitioning an `ACTIVE` ticket to `USED` under `FOR UPDATE` locking and logging all outcomes.
   */
  async verifyTicketOnline(
    user: AuthenticatedUser,
    tripId: string,
    dto: VerifyTicketDto,
  ): Promise<VerifyTicketResponseDto> {
    const trimmedQr =
      typeof dto.qrPayload === 'string' ? dto.qrPayload.trim() : '';
    const trimmedTicketId =
      typeof dto.ticketId === 'string' ? dto.ticketId.trim() : '';

    if (trimmedQr.length === 0 && trimmedTicketId.length === 0) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Provide either qrPayload or ticketId to verify a ticket.',
      );
    }

    const claims =
      trimmedQr.length > 0
        ? this.ticketCryptoService.verifySignedQrToken(trimmedQr)
        : null;

    return this.databaseService.withTransaction(async (trx) => {
      const now = new Date();
      const nowIso = now.toISOString();
      const trip = await assertVerifierCanAccessTrip(trx, user, tripId);

      // Invalid/tampered Ed25519 QR signature immediately rejected & logged before any trust is placed in claims.
      if (trimmedQr.length > 0 && !claims) {
        await this.recordVerificationLog(trx, {
          ticketId: null,
          rawTicketCode: toBoundedRawTicketCode(
            trimmedTicketId || trimmedQr,
          ),
          tripId: trip.id,
          operatorId: trip.operator_id,
          verifierUserId: user.sub,
          outcome: 'INVALID_SIGNATURE',
          scannedAtUtc: now,
        });

        return {
          valid: false,
          code: 'INVALID_SIGNATURE',
          ticketId: null,
          travelerName: null,
          seatLabel: null,
          verifiedAtUtc: nowIso,
          originalUsedAtUtc: null,
        };
      }

      const lookupCode = claims ? claims.tid : trimmedTicketId;
      const ticket = await trx
        .selectFrom('electronic_tickets')
        .selectAll()
        .where('ticket_code', '=', lookupCode)
        .forUpdate()
        .executeTakeFirst();

      if (!ticket) {
        const isWrongOperatorClaim =
          claims !== null && claims.oid !== trip.operator_id;
        const outcome = isWrongOperatorClaim ? 'WRONG_OPERATOR' : 'NOT_FOUND';

        await this.recordVerificationLog(trx, {
          ticketId: null,
          rawTicketCode: toBoundedRawTicketCode(lookupCode),
          tripId: trip.id,
          operatorId: trip.operator_id,
          verifierUserId: user.sub,
          outcome,
          scannedAtUtc: now,
        });

        return {
          valid: false,
          code: outcome,
          ticketId: isWrongOperatorClaim ? null : lookupCode,
          travelerName: null,
          seatLabel: null,
          verifiedAtUtc: nowIso,
          originalUsedAtUtc: null,
        };
      }

      // Cross-operator protection (`BR-005`): leave ticket_id NULL (`fk_tvl_ticket_tenant`) and mask PII.
      if (ticket.operator_id !== trip.operator_id) {
        await this.recordVerificationLog(trx, {
          ticketId: null,
          rawTicketCode: ticket.ticket_code,
          tripId: trip.id,
          operatorId: trip.operator_id,
          verifierUserId: user.sub,
          outcome: 'WRONG_OPERATOR',
          scannedAtUtc: now,
        });

        return {
          valid: false,
          code: 'WRONG_OPERATOR',
          ticketId: null,
          travelerName: null,
          seatLabel: null,
          verifiedAtUtc: nowIso,
          originalUsedAtUtc: null,
        };
      }

      if (ticket.trip_id !== trip.id || (claims && claims.trp !== trip.id)) {
        await this.recordVerificationLog(trx, {
          ticketId: ticket.id,
          rawTicketCode: ticket.ticket_code,
          tripId: trip.id,
          operatorId: trip.operator_id,
          verifierUserId: user.sub,
          outcome: 'WRONG_TRIP',
          scannedAtUtc: now,
        });

        return {
          valid: false,
          code: 'WRONG_TRIP',
          ticketId: ticket.ticket_code,
          travelerName: ticket.traveler_name,
          seatLabel: ticket.seat_label,
          verifiedAtUtc: nowIso,
          originalUsedAtUtc: ticket.used_at_utc
            ? ticket.used_at_utc.toISOString()
            : null,
        };
      }

      if (ticket.status === 'USED') {
        await this.recordVerificationLog(trx, {
          ticketId: ticket.id,
          rawTicketCode: ticket.ticket_code,
          tripId: trip.id,
          operatorId: trip.operator_id,
          verifierUserId: user.sub,
          outcome: 'ALREADY_USED',
          scannedAtUtc: now,
        });

        return {
          valid: false,
          code: 'ALREADY_USED',
          ticketId: ticket.ticket_code,
          travelerName: ticket.traveler_name,
          seatLabel: ticket.seat_label,
          verifiedAtUtc: nowIso,
          originalUsedAtUtc: ticket.used_at_utc
            ? ticket.used_at_utc.toISOString()
            : null,
        };
      }

      if (ticket.status === 'CANCELLED' || ticket.status === 'EXPIRED') {
        const outcome = ticket.status;
        await this.recordVerificationLog(trx, {
          ticketId: ticket.id,
          rawTicketCode: ticket.ticket_code,
          tripId: trip.id,
          operatorId: trip.operator_id,
          verifierUserId: user.sub,
          outcome,
          scannedAtUtc: now,
        });

        return {
          valid: false,
          code: outcome,
          ticketId: ticket.ticket_code,
          travelerName: ticket.traveler_name,
          seatLabel: ticket.seat_label,
          verifiedAtUtc: nowIso,
          originalUsedAtUtc: null,
        };
      }

      // Atomically transition ACTIVE -> USED (`BR-054`)
      await trx
        .updateTable('electronic_tickets')
        .set({
          status: 'USED',
          used_at_utc: now,
          updated_at_utc: now,
        })
        .where('id', '=', ticket.id)
        .execute();

      await this.recordVerificationLog(trx, {
        ticketId: ticket.id,
        rawTicketCode: ticket.ticket_code,
        tripId: trip.id,
        operatorId: trip.operator_id,
        verifierUserId: user.sub,
        outcome: 'VALID',
        scannedAtUtc: now,
      });

      return {
        valid: true,
        code: 'VALID',
        ticketId: ticket.ticket_code,
        travelerName: ticket.traveler_name,
        seatLabel: ticket.seat_label,
        verifiedAtUtc: nowIso,
        originalUsedAtUtc: null,
      };
    });
  }

  /**
   * Generates a privacy-minimized offline verification manifest containing ONLY boarding fields + public Ed25519 key (`FR-074`, `NFR-004`, `NFR-033`).
   */
  async downloadOfflinePackage(
    user: AuthenticatedUser,
    tripId: string,
    ipAddress?: string | null,
  ): Promise<OfflineTripPackageDto> {
    return this.databaseService.withTransaction(async (trx) => {
      const now = new Date();
      const trip = await assertVerifierCanAccessTrip(trx, user, tripId);

      if (trip.status !== 'PUBLISHED' && trip.status !== 'DEPARTED') {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'TRIP_NOT_BOOKABLE',
          `Offline verification package cannot be downloaded for a trip in ${trip.status} status.`,
        );
      }

      const routeLocations = await trx
        .selectFrom('direct_routes as dr')
        .innerJoin('locations as orig', 'orig.id', 'dr.origin_location_id')
        .innerJoin(
          'locations as dest',
          'dest.id',
          'dr.destination_location_id',
        )
        .select([
          'orig.name_en as origin_en',
          'dest.name_en as destination_en',
        ])
        .where('dr.id', '=', trip.route_id)
        .executeTakeFirstOrThrow();

      const ticketRows = await trx
        .selectFrom('electronic_tickets')
        .select(['ticket_code', 'traveler_name', 'seat_label', 'status'])
        .where('trip_id', '=', trip.id)
        .where('operator_id', '=', trip.operator_id)
        .orderBy('seat_label', 'asc')
        .execute();

      const tickets: OfflineTripPackageTicketDto[] = ticketRows.map((t) => ({
        ticketId: t.ticket_code,
        travelerName: t.traveler_name,
        seatLabel: t.seat_label,
        status: t.status,
      }));

      const departureTimeUtc = trip.departure_time_utc.toISOString();
      const manifestChecksum = computeManifestChecksum({
        tripId: trip.id,
        operatorId: trip.operator_id,
        departureTimeUtc,
        tickets,
      });

      const purgeBaseMs = Math.max(
        trip.estimated_arrival_time_utc.getTime(),
        trip.departure_time_utc.getTime(),
      );
      const purgeAfterUtc = new Date(purgeBaseMs + 24 * 3600_000);

      const pkg = await trx
        .insertInto('offline_sync_packages')
        .values({
          trip_id: trip.id,
          operator_id: trip.operator_id,
          staff_user_id: user.sub,
          ticket_count: tickets.length,
          manifest_checksum: manifestChecksum,
          generated_at_utc: now,
          purge_after_utc: purgeAfterUtc,
        })
        .returning('id')
        .executeTakeFirstOrThrow();

      await this.auditLogService.record(
        {
          actorId: user.sub,
          actorRole: user.role,
          operatorId: trip.operator_id,
          actionType: 'OFFLINE_PACKAGE_DOWNLOADED',
          targetEntityType: 'OfflineSyncPackage',
          targetEntityId: pkg.id,
          ipAddress,
          metadata: {
            tripId: trip.id,
            ticketCount: tickets.length,
            manifestChecksum,
          },
        },
        trx,
      );

      return {
        tripId: trip.id,
        operatorId: trip.operator_id,
        originEn: routeLocations.origin_en,
        destinationEn: routeLocations.destination_en,
        departureTimeUtc,
        syncedAtUtc: now.toISOString(),
        purgeAfterUtc: purgeAfterUtc.toISOString(),
        publicKeyEd25519: this.ticketCryptoService.getPublicKeyPem(),
        tickets,
      };
    });
  }

  private async recordVerificationLog(
    trx: Transaction<Database>,
    entry: {
      ticketId: string | null;
      rawTicketCode: string;
      tripId: string;
      operatorId: string;
      verifierUserId: string;
      outcome: string;
      scannedAtUtc: Date;
    },
  ): Promise<void> {
    await trx
      .insertInto('ticket_verification_logs')
      .values({
        ticket_id: entry.ticketId,
        raw_ticket_code: entry.rawTicketCode,
        trip_id: entry.tripId,
        operator_id: entry.operatorId,
        verifier_user_id: entry.verifierUserId,
        mode: 'ONLINE',
        outcome: entry.outcome,
        scanned_at_utc: entry.scannedAtUtc,
      })
      .execute();
  }
}
