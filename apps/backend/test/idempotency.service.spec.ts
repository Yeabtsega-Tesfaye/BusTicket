import {
  hashIdempotentRequest,
  IdempotencyService,
  normalizeIdempotencyKeyHeader,
} from '../src/common/services/idempotency.service';
import { DomainException } from '../src/common/exceptions/domain.exception';
import type { DatabaseService } from '../src/database/database.service';

describe('IdempotencyService & helpers (NFR-012)', () => {
  it('validates and normalizes Idempotency-Key UUID headers', () => {
    expect(normalizeIdempotencyKeyHeader(undefined)).toBeNull();
    expect(normalizeIdempotencyKeyHeader('   ')).toBeNull();
    expect(
      normalizeIdempotencyKeyHeader('550E8400-E29B-41D4-A716-446655440000'),
    ).toBe('550e8400-e29b-41d4-a716-446655440000');

    expect(() => normalizeIdempotencyKeyHeader('not-a-uuid')).toThrow(
      DomainException,
    );
  });

  it('produces order-independent SHA-256 hashes for equivalent JSON objects', () => {
    const h1 = hashIdempotentRequest('POST', '/api/v1/bookings', {
      holdId: '123',
      travelers: [{ b: 2, a: 1 }],
    });
    const h2 = hashIdempotentRequest('post', '/api/v1/bookings', {
      travelers: [{ a: 1, b: 2 }],
      holdId: '123',
    });
    const h3 = hashIdempotentRequest('POST', '/api/v1/bookings', {
      holdId: '456',
      travelers: [{ a: 1, b: 2 }],
    });

    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });

  it('replays cached responses on match and throws 409 IDEMPOTENCY_KEY_CONFLICT on payload mismatch', async () => {
    const key = '550e8400-e29b-41d4-a716-446655440000';
    const matchingHash = hashIdempotentRequest('POST', '/api/v1/bookings', {
      holdId: 'hold-1',
    });

    const selectChain = {
      select: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      executeTakeFirst: jest.fn().mockResolvedValue({
        id: 'idem-1',
        request_hash: matchingHash,
        response_body: { id: 'booking-1' },
        expires_at_utc: new Date(Date.now() + 60_000),
      }),
    };

    const fakeTrx = {
      selectFrom: jest.fn().mockReturnValue(selectChain),
      getExecutor: jest.fn().mockReturnValue({
        transformQuery: jest.fn((q: unknown) => q),
        compileQuery: jest.fn().mockReturnValue({ sql: '', parameters: [] }),
        executeQuery: jest.fn().mockResolvedValue({ rows: [] }),
      }),
    };

    const dbService = {
      withTransaction: jest.fn(async (fn: (trx: unknown) => Promise<unknown>) =>
        fn(fakeTrx),
      ),
    } as unknown as DatabaseService;

    const service = new IdempotencyService(dbService);
    const handler = jest.fn();

    const replayed = await service.runIdempotent(
      {
        actorId: 'user-1',
        idempotencyKeyHeader: key,
        method: 'POST',
        path: '/api/v1/bookings',
        payload: { holdId: 'hold-1' },
        successStatus: 201,
      },
      handler,
    );

    expect(replayed).toEqual({ id: 'booking-1' });
    expect(handler).not.toHaveBeenCalled();

    await expect(
      service.runIdempotent(
        {
          actorId: 'user-1',
          idempotencyKeyHeader: key,
          method: 'POST',
          path: '/api/v1/bookings',
          payload: { holdId: 'hold-different' },
          successStatus: 201,
        },
        handler,
      ),
    ).rejects.toMatchObject({
      response: { code: 'IDEMPOTENCY_KEY_CONFLICT' },
    });
  });
});
