import {
  HttpStatus,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Transaction } from 'kysely';
import type { Transporter } from 'nodemailer';
import {
  buildPaginationMeta,
  type PaginationMeta,
} from '../../common/dto/pagination-query.dto';
import { DomainException } from '../../common/exceptions/domain.exception';
import { createSmtpMailer } from '../../common/utils/smtp-mailer.util';
import { DatabaseService } from '../../database/database.service';
import type {
  Database,
  LanguageCode,
  NotificationChannel,
} from '../../database/database.types';
import {
  toNotificationItemDto,
  type ListNotificationsQueryDto,
  type NotificationItemDto,
} from './dto/notifications.dto';
import { FcmSenderService } from './fcm-sender.service';

export interface BilingualNotificationPayload {
  userId: string;
  bookingId?: string | null;
  eventType: string;
  titleEn: string;
  titleAm: string;
  bodyEn: string;
  bodyAm: string;
}

interface ClaimedNotificationJob {
  id: string;
  channel: NotificationChannel;
  title: string;
  body: string;
  retry_count: number;
  event_type: string;
  booking_id: string | null;
  email: string | null;
  fcm_device_token: string | null;
}

/**
 * Enqueues bilingual notifications inside core DB transactions (`BR-069`, `BR-074`),
 * dispatches async SMTP + FCM delivery with 3x exponential-backoff retries (`FR-090`),
 * and exposes the user notification inbox (`GET /notifications`, `PATCH /notifications/:id/read`).
 */
@Injectable()
export class NotificationQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationQueueService.name);
  private readonly transporter: Transporter;
  private readonly fromAddress: string;
  private readonly baseRetrySeconds: number;
  private intervalTimer: NodeJS.Timeout | null = null;
  private activeBatchPromise: Promise<number> | null = null;
  private isShuttingDown = false;

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly configService: ConfigService,
    private readonly fcmSenderService: FcmSenderService,
  ) {
    const mailer = createSmtpMailer(configService);
    this.transporter = mailer.transporter;
    this.fromAddress = mailer.fromAddress;
    this.baseRetrySeconds =
      configService.get<number>('NOTIFICATION_RETRY_BASE_SECONDS') ?? 10;
  }

  onModuleInit(): void {
    const intervalMs =
      this.configService.get<number>('NOTIFICATION_WORKER_INTERVAL_MS') ??
      5_000;

    this.intervalTimer = setInterval(() => {
      if (this.isShuttingDown || this.activeBatchPromise !== null) {
        return;
      }
      const batchPromise = this.processQueuedNotifications()
        .catch((err: unknown) => {
          if (!this.isShuttingDown) {
            this.logger.error(
              'Notification delivery worker encountered an error',
              err instanceof Error ? err.stack : String(err),
            );
          }
          return 0;
        })
        .finally(() => {
          if (this.activeBatchPromise === batchPromise) {
            this.activeBatchPromise = null;
          }
        });
      this.activeBatchPromise = batchPromise;
    }, intervalMs);

    this.intervalTimer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    this.isShuttingDown = true;
    if (this.intervalTimer !== null) {
      clearInterval(this.intervalTimer);
      this.intervalTimer = null;
    }
    if (this.activeBatchPromise !== null) {
      await this.activeBatchPromise;
    }
  }

  /**
   * Queues localized notification rows inside the caller's DB transaction without external network I/O (`NFR-011`).
   */
  async enqueueForUsers(
    trx: Transaction<Database>,
    items: ReadonlyArray<BilingualNotificationPayload>,
  ): Promise<void> {
    if (items.length === 0) {
      return;
    }

    const userIds = Array.from(new Set(items.map((item) => item.userId)));
    const users = await trx
      .selectFrom('users as u')
      .leftJoin('passenger_profiles as pp', 'pp.user_id', 'u.id')
      .select([
        'u.id',
        'u.role',
        'u.email',
        'u.preferred_language',
        'pp.notify_via_email',
        'pp.notify_via_push',
      ])
      .where('u.id', 'in', userIds)
      .execute();

    const userMap = new Map(users.map((u) => [u.id, u]));
    const rowsToInsert: Array<{
      user_id: string;
      booking_id: string | null;
      channel: NotificationChannel;
      language: LanguageCode;
      event_type: string;
      title: string;
      body: string;
      delivery_status: 'QUEUED';
    }> = [];

    for (const item of items) {
      const user = userMap.get(item.userId);
      if (!user) {
        continue;
      }

      const lang: LanguageCode = user.preferred_language;
      const title = lang === 'am' ? item.titleAm : item.titleEn;
      const body = lang === 'am' ? item.bodyAm : item.bodyEn;
      const allowEmail = user.notify_via_email ?? true;
      const allowPush = user.notify_via_push ?? true;

      if (allowEmail && user.email) {
        rowsToInsert.push({
          user_id: item.userId,
          booking_id: item.bookingId ?? null,
          channel: 'EMAIL',
          language: lang,
          event_type: item.eventType,
          title,
          body,
          delivery_status: 'QUEUED',
        });
      }

      if (allowPush && user.role === 'PASSENGER') {
        rowsToInsert.push({
          user_id: item.userId,
          booking_id: item.bookingId ?? null,
          channel: 'FCM_PUSH',
          language: lang,
          event_type: item.eventType,
          title,
          body,
          delivery_status: 'QUEUED',
        });
      }
    }

    if (rowsToInsert.length > 0) {
      await trx.insertInto('notification_records').values(rowsToInsert).execute();
    }
  }

  /**
   * Claims due `QUEUED` notifications using a short DB lease, dispatches externally without holding DB locks,
   * and updates `SENT` or schedules exponential backoff retry up to 3 attempts (`FAILED` at retry 3).
   */
  async processQueuedNotifications(now: Date = new Date()): Promise<number> {
    const leaseUntil = new Date(now.getTime() + 60_000);

    const claimedJobs = await this.databaseService.withTransaction(
      async (trx) => {
        const dueRows = await trx
          .selectFrom('notification_records')
          .select('id')
          .where('delivery_status', '=', 'QUEUED')
          .where('next_attempt_at_utc', '<=', now)
          .orderBy('created_at_utc', 'asc')
          .limit(25)
          .forUpdate()
          .skipLocked()
          .execute();

        if (dueRows.length === 0) {
          return [] as ClaimedNotificationJob[];
        }

        const dueIds = dueRows.map((r) => r.id);

        await trx
          .updateTable('notification_records')
          .set({ next_attempt_at_utc: leaseUntil })
          .where('id', 'in', dueIds)
          .execute();

        return trx
          .selectFrom('notification_records as nr')
          .innerJoin('users as u', 'u.id', 'nr.user_id')
          .leftJoin('passenger_profiles as pp', 'pp.user_id', 'u.id')
          .select([
            'nr.id',
            'nr.channel',
            'nr.title',
            'nr.body',
            'nr.retry_count',
            'nr.event_type',
            'nr.booking_id',
            'u.email',
            'pp.fcm_device_token',
          ])
          .where('nr.id', 'in', dueIds)
          .execute();
      },
    );

    for (const job of claimedJobs) {
      await this.deliverSingleJob(job, now);
    }

    return claimedJobs.length;
  }

  async listMyNotifications(
    userId: string,
    query: ListNotificationsQueryDto,
  ): Promise<{ data: NotificationItemDto[]; pagination: PaginationMeta }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    let countQuery = this.databaseService.db
      .selectFrom('notification_records')
      .select((eb) => eb.fn.count<string>('id').as('total'))
      .where('user_id', '=', userId);

    let rowsQuery = this.databaseService.db
      .selectFrom('notification_records')
      .selectAll()
      .where('user_id', '=', userId);

    if (query.unreadOnly === true) {
      countQuery = countQuery.where('read_at_utc', 'is', null);
      rowsQuery = rowsQuery.where('read_at_utc', 'is', null);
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
      data: rows.map(toNotificationItemDto),
      pagination: buildPaginationMeta(page, limit, Number(countRow.total)),
    };
  }

  async markNotificationRead(
    userId: string,
    notificationId: string,
  ): Promise<NotificationItemDto> {
    const existing = await this.databaseService.db
      .selectFrom('notification_records')
      .selectAll()
      .where('id', '=', notificationId)
      .executeTakeFirst();

    if (!existing) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'NOTIFICATION_NOT_FOUND',
        'Notification record not found.',
      );
    }

    if (existing.user_id !== userId) {
      throw new DomainException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'You do not have access to this notification.',
      );
    }

    if (existing.read_at_utc !== null) {
      return toNotificationItemDto(existing);
    }

    const updated = await this.databaseService.db
      .updateTable('notification_records')
      .set({ read_at_utc: new Date() })
      .where('id', '=', existing.id)
      .returningAll()
      .executeTakeFirstOrThrow();

    return toNotificationItemDto(updated);
  }

  async dispatchEmail(to: string, subject: string, text: string): Promise<void> {
    await this.transporter.sendMail({
      from: this.fromAddress,
      to,
      subject,
      text,
    });
  }

  private async deliverSingleJob(
    job: ClaimedNotificationJob,
    now: Date,
  ): Promise<void> {
    try {
      if (job.channel === 'EMAIL') {
        if (!job.email) {
          throw new Error('Recipient email address is missing.');
        }
        await this.dispatchEmail(job.email, job.title, job.body);
      } else {
        await this.fcmSenderService.sendPush({
          token: job.fcm_device_token,
          title: job.title,
          body: job.body,
          data: {
            eventType: job.event_type,
            ...(job.booking_id ? { bookingId: job.booking_id } : {}),
          },
        });
      }

      await this.databaseService.db
        .updateTable('notification_records')
        .set({
          delivery_status: 'SENT',
          sent_at_utc: now,
          last_error: null,
        })
        .where('id', '=', job.id)
        .execute();
    } catch (error) {
      const errorMsg = (
        error instanceof Error ? error.message : 'Notification delivery failed'
      ).slice(0, 500);
      const nextRetryCount = Math.min(3, job.retry_count + 1);
      const exhausted = nextRetryCount >= 3;
      const backoffSeconds =
        this.baseRetrySeconds * Math.pow(2, Math.max(0, nextRetryCount - 1));
      const nextAttemptAtUtc = new Date(
        now.getTime() + backoffSeconds * 1000,
      );

      await this.databaseService.db
        .updateTable('notification_records')
        .set({
          delivery_status: exhausted ? 'FAILED' : 'QUEUED',
          retry_count: nextRetryCount,
          next_attempt_at_utc: nextAttemptAtUtc,
          last_error: errorMsg,
        })
        .where('id', '=', job.id)
        .execute();
    }
  }
}
