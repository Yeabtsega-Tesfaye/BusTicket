import type { ConfigService } from '@nestjs/config';
import type { DatabaseService } from '../src/database/database.service';
import type { FcmSenderService } from '../src/modules/notifications/fcm-sender.service';
import { NotificationQueueService } from '../src/modules/notifications/notification-queue.service';

describe('NotificationQueueService exponential backoff retries (FR-090)', () => {
  it('progresses retry_count 0 -> 1 -> 2 -> 3 (FAILED) with exponential backoff without crashing', async () => {
    const updateCalls: Array<Record<string, unknown>> = [];
    const now = new Date('2026-08-15T10:00:00.000Z');

    let currentRetryCount = 0;

    const fakeDb = {
      selectFrom: jest.fn().mockImplementation(() => ({
        innerJoin: jest.fn().mockReturnThis(),
        leftJoin: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        forUpdate: jest.fn().mockReturnThis(),
        skipLocked: jest.fn().mockReturnThis(),
        execute: jest.fn().mockImplementation(() =>
          Promise.resolve([
            {
              id: 'notif-1',
              channel: 'FCM_PUSH',
              title: 'Title',
              body: 'Body',
              retry_count: currentRetryCount,
              event_type: 'BOOKING_CONFIRMED',
              booking_id: 'booking-1',
              email: 'user@example.com',
              fcm_device_token: 'tok-1',
            },
          ]),
        ),
      })),
      updateTable: jest.fn().mockImplementation(() => ({
        set: jest.fn().mockImplementation((payload: Record<string, unknown>) => {
          if ('retry_count' in payload || 'delivery_status' in payload) {
            updateCalls.push(payload);
          }
          return {
            where: jest.fn().mockReturnValue({
              execute: jest.fn().mockResolvedValue([]),
            }),
          };
        }),
      })),
    };

    const dbService = {
      db: fakeDb,
      withTransaction: jest.fn(async (fn: (trx: unknown) => Promise<unknown>) =>
        fn(fakeDb),
      ),
    } as unknown as DatabaseService;

    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'NOTIFICATION_RETRY_BASE_SECONDS') {
          return 10;
        }
        if (key === 'SMTP_PORT') {
          return 1025;
        }
        return undefined;
      }),
    } as unknown as ConfigService;

    const fcmSenderService = {
      sendPush: jest.fn().mockRejectedValue(new Error('FCM timeout')),
    } as unknown as FcmSenderService;

    const service = new NotificationQueueService(
      dbService,
      configService,
      fcmSenderService,
    );

    // Attempt 1 (retry_count 0 -> 1, +10s backoff, stays QUEUED)
    await service.processQueuedNotifications(now);
    // Attempt 2 (retry_count 1 -> 2, +20s backoff, stays QUEUED)
    currentRetryCount = 1;
    await service.processQueuedNotifications(now);
    // Attempt 3 (retry_count 2 -> 3, transitions to FAILED)
    currentRetryCount = 2;
    await service.processQueuedNotifications(now);

    expect(updateCalls).toHaveLength(3);
    expect(updateCalls[0]).toMatchObject({
      delivery_status: 'QUEUED',
      retry_count: 1,
      next_attempt_at_utc: new Date(now.getTime() + 10_000),
    });
    expect(updateCalls[1]).toMatchObject({
      delivery_status: 'QUEUED',
      retry_count: 2,
      next_attempt_at_utc: new Date(now.getTime() + 20_000),
    });
    expect(updateCalls[2]).toMatchObject({
      delivery_status: 'FAILED',
      retry_count: 3,
    });
  });
});
