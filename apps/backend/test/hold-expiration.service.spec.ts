import type { ConfigService } from '@nestjs/config';
import type { DatabaseService } from '../src/database/database.service';
import { HoldExpirationService } from '../src/modules/holds/hold-expiration.service';

describe('HoldExpirationService', () => {
  it('returns 0 immediately when PostgreSQL advisory lock is already held by another worker', async () => {
    const fakeTrx = {
      getExecutor: jest.fn().mockReturnValue({
        transformQuery: jest.fn((q: unknown) => q),
        compileQuery: jest.fn().mockReturnValue({ sql: '', parameters: [] }),
        executeQuery: jest.fn().mockResolvedValue({
          rows: [{ acquired: false }],
        }),
      }),
    };

    const dbService = {
      withTransaction: jest.fn(async (fn: (trx: unknown) => Promise<number>) =>
        fn(fakeTrx),
      ),
    } as unknown as DatabaseService;

    const configService = {
      get: jest.fn().mockReturnValue(15_000),
    } as unknown as ConfigService;

    const service = new HoldExpirationService(dbService, configService);
    const swept = await service.sweepExpiredHolds();
    expect(swept).toBe(0);
  });

  it('registers and tears down the periodic timer cleanly without open handles', async () => {
    jest.useFakeTimers();
    const dbService = {
      withTransaction: jest.fn().mockResolvedValue(0),
    } as unknown as DatabaseService;
    const configService = {
      get: jest.fn().mockReturnValue(15_000),
    } as unknown as ConfigService;

    const service = new HoldExpirationService(dbService, configService);
    service.onModuleInit();
    expect(jest.getTimerCount()).toBe(1);

    await service.onModuleDestroy();
    expect(jest.getTimerCount()).toBe(0);
    jest.useRealTimers();
  });
});
