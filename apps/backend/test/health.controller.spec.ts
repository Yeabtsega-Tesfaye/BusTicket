import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../src/common/exceptions/domain.exception';
import type { DatabaseService } from '../src/database/database.service';
import { HealthController } from '../src/health/health.controller';

describe('HealthController', () => {
  it('returns ok status when PostgreSQL ping succeeds', async () => {
    const mockDb = {
      ping: jest.fn().mockResolvedValue({ ok: true, latencyMs: 3 }),
    } as unknown as DatabaseService;

    const controller = new HealthController(mockDb);
    const result = await controller.checkHealth();

    expect(result).toEqual({
      status: 'ok',
      service: 'busticket-ethiopia-backend',
      database: { status: 'up', latencyMs: 3 },
      timestampUtc: expect.any(String) as string,
    });
  });

  it('throws 503 DATABASE_UNAVAILABLE when PostgreSQL ping fails', async () => {
    const mockDb = {
      ping: jest.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    } as unknown as DatabaseService;

    const controller = new HealthController(mockDb);

    await expect(controller.checkHealth()).rejects.toThrow(DomainException);
    try {
      await controller.checkHealth();
    } catch (error) {
      expect(error).toBeInstanceOf(DomainException);
      const domainError = error as DomainException;
      expect(domainError.getStatus()).toBe(HttpStatus.SERVICE_UNAVAILABLE);
      expect(domainError.getResponse()).toEqual({
        code: 'DATABASE_UNAVAILABLE',
        message: 'PostgreSQL database connectivity check failed.',
      });
    }
  });
});
