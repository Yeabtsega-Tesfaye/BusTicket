import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { sql } from 'kysely';
import { expireSeatHoldsByIds } from '../../common/utils/hold-cleanup.util';
import { DatabaseService } from '../../database/database.service';

/**
 * Periodically reaps overdue unpaid seat holds (`<= 60s` interval) without blocking multi-instance deployments
 * using `pg_try_advisory_xact_lock` and `FOR UPDATE SKIP LOCKED` (`FR-047`, `BR-029`).
 */
@Injectable()
export class HoldExpirationService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(HoldExpirationService.name);
  private intervalTimer: NodeJS.Timeout | null = null;
  private activeSweepPromise: Promise<number> | null = null;
  private isShuttingDown = false;

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly configService: ConfigService,
  ) {}

  onModuleInit(): void {
    const intervalMs =
      this.configService.get<number>('HOLD_SWEEP_INTERVAL_MS') ?? 15_000;

    this.intervalTimer = setInterval(() => {
      if (this.isShuttingDown || this.activeSweepPromise !== null) {
        return;
      }
      const sweepPromise = this.sweepExpiredHolds()
        .catch((err: unknown) => {
          if (!this.isShuttingDown) {
            this.logger.error(
              'Failed to sweep expired seat holds',
              err instanceof Error ? err.stack : String(err),
            );
          }
          return 0;
        })
        .finally(() => {
          if (this.activeSweepPromise === sweepPromise) {
            this.activeSweepPromise = null;
          }
        });
      this.activeSweepPromise = sweepPromise;
    }, intervalMs);

    // Allow clean Node/Jest shutdown without hanging the event loop.
    this.intervalTimer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    this.isShuttingDown = true;
    if (this.intervalTimer !== null) {
      clearInterval(this.intervalTimer);
      this.intervalTimer = null;
    }
    if (this.activeSweepPromise !== null) {
      await this.activeSweepPromise;
    }
  }

  /**
   * Reaps up to 500 expired ACTIVE holds atomically under a non-blocking PostgreSQL advisory lock.
   */
  async sweepExpiredHolds(now: Date = new Date()): Promise<number> {
    return this.databaseService.withTransaction(async (trx) => {
      const lockRes = await sql<{ acquired: boolean }>`
        SELECT pg_try_advisory_xact_lock(hashtext('bte_hold_expiration_sweep')) AS acquired
      `.execute(trx);

      if (lockRes.rows[0]?.acquired !== true) {
        return 0;
      }

      const expiredHoldRows = await trx
        .selectFrom('seat_holds')
        .select('id')
        .where('status', '=', 'ACTIVE')
        .where('expires_at_utc', '<=', now)
        .orderBy('expires_at_utc', 'asc')
        .limit(500)
        .forUpdate()
        .skipLocked()
        .execute();

      const expiredCount = await expireSeatHoldsByIds(
        trx,
        expiredHoldRows.map((row) => row.id),
        now,
      );

      // Defensive sweep for any overdue HELD seat rows lacking an ACTIVE hold pointer.
      await trx
        .updateTable('trip_seat_inventory')
        .set({
          status: 'AVAILABLE',
          seat_hold_id: null,
          hold_expires_at_utc: null,
          version: sql`version + 1`,
          updated_at_utc: now,
        })
        .where('status', '=', 'HELD')
        .where('hold_expires_at_utc', '<=', now)
        .execute();

      return expiredCount;
    });
  }
}
