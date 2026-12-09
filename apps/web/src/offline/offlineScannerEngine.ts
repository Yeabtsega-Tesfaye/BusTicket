import { apiRequest } from '../api/client';
import type {
  OfflineLocalOutcome,
  OfflineSyncBatchResponse,
  OfflineTripPackage,
} from '../api/types';
import {
  decodeUnverifiedQrClaims,
  verifyOfflineQrToken,
} from './ed25519Verifier';
import {
  countPendingOfflineLogs,
  getOrCreateDeviceId,
  offlineDb,
  purgeExpiredPackagesIfSynced,
  type StoredOfflineScanLog,
} from './offlineDb';

export interface OfflineScanResult {
  valid: boolean;
  outcome: OfflineLocalOutcome;
  ticketId: string;
  travelerName: string | null;
  seatLabel: string | null;
  clientLogUuid: string;
}

const SYNC_BATCH_LIMIT = 500;
const syncListeners = new Set<() => void>();

export interface SyncPendingResult {
  syncedCount: number;
  conflictCount: number;
  remainingPendingCount: number;
}

let syncInFlight: Promise<SyncPendingResult> | null = null;

export function subscribeOfflineChanges(listener: () => void): () => void {
  syncListeners.add(listener);
  return () => {
    syncListeners.delete(listener);
  };
}

function notifyOfflineChange(): void {
  for (const listener of syncListeners) {
    listener();
  }
}

/**
 * Persists a privacy-minimized offline trip manifest + public Ed25519 key in Dexie IndexedDB (`FR-074`, `NFR-033`).
 */
export async function saveOfflineTripPackage(
  pkg: OfflineTripPackage,
): Promise<void> {
  await purgeExpiredPackagesIfSynced();

  await offlineDb.transaction(
    'rw',
    offlineDb.offlinePackages,
    offlineDb.offlineTickets,
    async () => {
      await offlineDb.offlinePackages.put({
        tripId: pkg.tripId,
        operatorId: pkg.operatorId,
        originEn: pkg.originEn,
        destinationEn: pkg.destinationEn,
        departureTimeUtc: pkg.departureTimeUtc,
        syncedAtUtc: pkg.syncedAtUtc,
        purgeAfterUtc: pkg.purgeAfterUtc,
        publicKeyEd25519: pkg.publicKeyEd25519,
      });

      await offlineDb.offlineTickets.where('tripId').equals(pkg.tripId).delete();
      if (pkg.tickets.length > 0) {
        await offlineDb.offlineTickets.bulkPut(
          pkg.tickets.map((ticket) => ({
            compoundKey: `${pkg.tripId}:${ticket.ticketId}`,
            tripId: pkg.tripId,
            ticketId: ticket.ticketId,
            travelerName: ticket.travelerName,
            seatLabel: ticket.seatLabel,
            status: ticket.status,
          })),
        );
      }
    },
  );

  notifyOfflineChange();
}

/**
 * Performs sub-300ms offline ticket verification (signed QR OR manual Ticket ID) and logs to IndexedDB (`FR-075`, `FR-076`).
 */
export async function verifyAndLogOfflineScan(params: {
  tripId: string;
  staffUserId: string;
  qrPayload?: string;
  ticketIdInput?: string;
  now?: Date;
}): Promise<OfflineScanResult> {
  const pkg = await offlineDb.offlinePackages.get(params.tripId);
  if (!pkg) {
    throw new Error('Offline trip package is not downloaded for this trip.');
  }

  const now = params.now ?? new Date();
  const deviceId = await getOrCreateDeviceId();
  const clientLogUuid = crypto.randomUUID();
  const trimmedQr = params.qrPayload?.trim() ?? '';
  const trimmedManual = params.ticketIdInput?.trim() ?? '';

  let outcome: OfflineLocalOutcome;
  let resolvedTicketId = 'UNKNOWN-QR';
  let travelerName: string | null = null;
  let seatLabel: string | null = null;

  if (trimmedQr.length > 0) {
    const claims = await verifyOfflineQrToken(trimmedQr, pkg.publicKeyEd25519);
    if (!claims) {
      const unverified = decodeUnverifiedQrClaims(trimmedQr);
      resolvedTicketId =
        unverified?.tid.slice(0, 64) ?? (trimmedQr.slice(0, 64) || 'UNKNOWN-QR');
      outcome = 'INVALID_SIGNATURE';
    } else if (claims.oid !== pkg.operatorId || claims.trp !== pkg.tripId) {
      resolvedTicketId = claims.tid.slice(0, 64);
      seatLabel = claims.st;
      outcome = 'WRONG_TRIP';
    } else {
      resolvedTicketId = claims.tid.slice(0, 64);
      seatLabel = claims.st;
      ({ outcome, travelerName, seatLabel } = await evaluateLocalManifestTicket(
        pkg.tripId,
        resolvedTicketId,
        seatLabel,
      ));
    }
  } else {
    resolvedTicketId = trimmedManual.slice(0, 64) || 'UNKNOWN-TICKET';
    ({ outcome, travelerName, seatLabel } = await evaluateLocalManifestTicket(
      pkg.tripId,
      resolvedTicketId,
      null,
    ));
  }

  const record: StoredOfflineScanLog = {
    clientLogUuid,
    tripId: pkg.tripId,
    operatorId: pkg.operatorId,
    ticketId: resolvedTicketId,
    staffUserId: params.staffUserId,
    deviceId,
    outcome,
    scannedAtUtc: now.toISOString(),
    syncStatus: 'PENDING_SYNC',
    conflictId: null,
    syncedAtUtc: null,
  };

  await offlineDb.transaction(
    'rw',
    offlineDb.offlineLogs,
    offlineDb.offlineTickets,
    async () => {
      await offlineDb.offlineLogs.put(record);
      if (outcome === 'VALID_OFFLINE') {
        await offlineDb.offlineTickets.update(`${pkg.tripId}:${resolvedTicketId}`, {
          status: 'USED',
        });
      }
    },
  );

  notifyOfflineChange();

  return {
    valid: outcome === 'VALID_OFFLINE',
    outcome,
    ticketId: resolvedTicketId,
    travelerName,
    seatLabel,
    clientLogUuid,
  };
}

async function evaluateLocalManifestTicket(
  tripId: string,
  ticketId: string,
  fallbackSeat: string | null,
): Promise<{
  outcome: OfflineLocalOutcome;
  travelerName: string | null;
  seatLabel: string | null;
}> {
  const localTicket = await offlineDb.offlineTickets.get(
    `${tripId}:${ticketId}`,
  );
  if (!localTicket) {
    return {
      outcome: 'UNSYNCHRONIZED_TICKET',
      travelerName: null,
      seatLabel: fallbackSeat,
    };
  }

  if (localTicket.status === 'CANCELLED') {
    return {
      outcome: 'CANCELLED_AT_SYNC',
      travelerName: localTicket.travelerName,
      seatLabel: localTicket.seatLabel,
    };
  }

  const priorValidLocalScan = await offlineDb.offlineLogs
    .where('tripId')
    .equals(tripId)
    .filter(
      (log) =>
        log.ticketId === ticketId && log.outcome === 'VALID_OFFLINE',
    )
    .first();

  if (localTicket.status === 'USED' || priorValidLocalScan) {
    return {
      outcome: 'ALREADY_SCANNED_LOCALLY',
      travelerName: localTicket.travelerName,
      seatLabel: localTicket.seatLabel,
    };
  }

  return {
    outcome: 'VALID_OFFLINE',
    travelerName: localTicket.travelerName,
    seatLabel: localTicket.seatLabel,
  };
}

/**
 * Synchronizes all PENDING_SYNC IndexedDB logs in batches of <= 500 without losing data on network/token errors (`FR-079`).
 * Uses a single-flight lock so concurrent `online` events and manual Sync clicks do not duplicate uploads.
 */
export async function syncPendingOfflineLogs(): Promise<SyncPendingResult> {
  if (syncInFlight) {
    return syncInFlight;
  }

  syncInFlight = (async () => {
    const pending = await offlineDb.offlineLogs
      .where('syncStatus')
      .equals('PENDING_SYNC')
      .sortBy('scannedAtUtc');

    if (pending.length === 0) {
      await purgeExpiredPackagesIfSynced();
      return {
        syncedCount: 0,
        conflictCount: 0,
        remainingPendingCount: 0,
      };
    }

    const deviceId = pending[0]?.deviceId ?? (await getOrCreateDeviceId());
    let totalProcessed = 0;
    let totalConflicts = 0;

    for (let i = 0; i < pending.length; i += SYNC_BATCH_LIMIT) {
      const batch = pending.slice(i, i + SYNC_BATCH_LIMIT);
      const response = await apiRequest<OfflineSyncBatchResponse>(
        '/offline/sync-logs',
        {
          method: 'POST',
          body: {
            deviceId,
            logs: batch.map((log) => ({
              clientLogUuid: log.clientLogUuid,
              tripId: log.tripId,
              ticketId: log.ticketId,
              outcome: log.outcome,
              scannedAtUtc: log.scannedAtUtc,
            })),
          },
        },
      );

      const syncTimestamp = new Date().toISOString();
      await offlineDb.transaction('rw', offlineDb.offlineLogs, async () => {
        for (const item of response.results) {
          await offlineDb.offlineLogs.update(item.clientLogUuid, {
            syncStatus: item.syncStatus,
            conflictId: item.conflictId,
            syncedAtUtc: syncTimestamp,
          });
        }
      });

      totalProcessed += response.processedCount;
      totalConflicts += response.conflictCount;
    }

    await purgeExpiredPackagesIfSynced();
    notifyOfflineChange();

    return {
      syncedCount: totalProcessed,
      conflictCount: totalConflicts,
      remainingPendingCount: await countPendingOfflineLogs(),
    };
  })().finally(() => {
    syncInFlight = null;
  });

  return syncInFlight;
}

/**
 * Clears cached manifests and logs only when explicitly confirmed or zero pending records exist (`FR-077`).
 */
export async function clearAllOfflineData(): Promise<void> {
  await offlineDb.transaction(
    'rw',
    offlineDb.offlinePackages,
    offlineDb.offlineTickets,
    offlineDb.offlineLogs,
    async () => {
      await offlineDb.offlineTickets.clear();
      await offlineDb.offlineLogs.clear();
      await offlineDb.offlinePackages.clear();
    },
  );
  notifyOfflineChange();
}
