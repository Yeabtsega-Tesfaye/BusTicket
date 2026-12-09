import Dexie, { type Table } from 'dexie';
import type {
  OfflineBatchSyncItemStatus,
  OfflineLocalOutcome,
  TicketStatus,
} from '../api/types';

export interface StoredOfflinePackage {
  tripId: string;
  operatorId: string;
  originEn: string;
  destinationEn: string;
  departureTimeUtc: string;
  syncedAtUtc: string;
  purgeAfterUtc: string;
  publicKeyEd25519: string;
}

export interface StoredOfflineTicket {
  compoundKey: string; // `${tripId}:${ticketId}`
  tripId: string;
  ticketId: string;
  travelerName: string;
  seatLabel: string;
  status: TicketStatus;
}

export interface StoredOfflineScanLog {
  clientLogUuid: string;
  tripId: string;
  operatorId: string;
  ticketId: string;
  staffUserId: string;
  deviceId: string;
  outcome: OfflineLocalOutcome;
  scannedAtUtc: string;
  syncStatus: 'PENDING_SYNC' | OfflineBatchSyncItemStatus;
  conflictId: string | null;
  syncedAtUtc: string | null;
}

export interface DeviceMetaRecord {
  key: string;
  value: string;
}

class BusTicketOfflineDexieDb extends Dexie {
  offlinePackages!: Table<StoredOfflinePackage, string>;
  offlineTickets!: Table<StoredOfflineTicket, string>;
  offlineLogs!: Table<StoredOfflineScanLog, string>;
  deviceMeta!: Table<DeviceMetaRecord, string>;

  constructor() {
    super('BusTicketOfflineDb_v1');
    this.version(1).stores({
      offlinePackages: 'tripId, operatorId, purgeAfterUtc',
      offlineTickets: 'compoundKey, tripId, ticketId',
      offlineLogs: 'clientLogUuid, tripId, ticketId, syncStatus, scannedAtUtc',
      deviceMeta: 'key',
    });
  }
}

export const offlineDb = new BusTicketOfflineDexieDb();

/**
 * Generates or retrieves a durable per-browser-profile UUID deviceId (`NFR-030`, `FR-076`).
 */
export async function getOrCreateDeviceId(): Promise<string> {
  const existing = await offlineDb.deviceMeta.get('deviceId');
  if (existing?.value) {
    return existing.value;
  }
  const created = crypto.randomUUID();
  await offlineDb.deviceMeta.put({ key: 'deviceId', value: created });
  return created;
}

/**
 * Counts unsynchronized offline logs currently awaiting backend reconciliation (`FR-077`).
 */
export async function countPendingOfflineLogs(): Promise<number> {
  return offlineDb.offlineLogs.where('syncStatus').equals('PENDING_SYNC').count();
}

/**
 * Auto-purges downloaded manifests >= 24h post-departure once zero PENDING_SYNC logs remain for that trip (`NFR-033`).
 */
export async function purgeExpiredPackagesIfSynced(
  now: Date = new Date(),
): Promise<number> {
  const packages = await offlineDb.offlinePackages.toArray();
  let purgedCount = 0;

  for (const pkg of packages) {
    const purgeAtMs = new Date(pkg.purgeAfterUtc).getTime();
    if (Number.isNaN(purgeAtMs) || now.getTime() < purgeAtMs) {
      continue;
    }

    const pendingForTrip = await offlineDb.offlineLogs
      .where('tripId')
      .equals(pkg.tripId)
      .filter((log) => log.syncStatus === 'PENDING_SYNC')
      .count();

    if (pendingForTrip > 0) {
      continue;
    }

    await offlineDb.transaction(
      'rw',
      offlineDb.offlinePackages,
      offlineDb.offlineTickets,
      offlineDb.offlineLogs,
      async () => {
        await offlineDb.offlineTickets.where('tripId').equals(pkg.tripId).delete();
        await offlineDb.offlineLogs.where('tripId').equals(pkg.tripId).delete();
        await offlineDb.offlinePackages.delete(pkg.tripId);
      },
    );
    purgedCount += 1;
  }

  return purgedCount;
}

/**
 * Heuristic detection of private/incognito browsing to warn and block durable offline preparation (`NFR-033`, `ASM-06`).
 */
export async function detectPrivateBrowsingMode(): Promise<boolean> {
  if (typeof navigator === 'undefined') {
    return false;
  }

  if (typeof indexedDB === 'undefined') {
    return true;
  }

  try {
    if (navigator.storage?.estimate) {
      const estimate = await navigator.storage.estimate();
      // Chrome/Edge incognito and Safari private quota caps are typically small (< 200 MB vs normal multi-GB quotas)
      if (
        typeof estimate.quota === 'number' &&
        estimate.quota > 0 &&
        estimate.quota < 150 * 1024 * 1024
      ) {
        return true;
      }
    }
  } catch {
    return true;
  }

  return false;
}
