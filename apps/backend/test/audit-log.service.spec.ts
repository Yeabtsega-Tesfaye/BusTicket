import type { Transaction } from 'kysely';
import type { DatabaseService } from '../src/database/database.service';
import type { Database } from '../src/database/database.types';
import {
  AuditLogService,
  redactAuditMetadata,
  sanitizeIpAddress,
} from '../src/modules/audit/audit-log.service';

describe('AuditLogService', () => {
  it('sanitizes IPv4, IPv4-mapped IPv6, proxy chains, and invalid INET inputs', () => {
    expect(sanitizeIpAddress('::ffff:127.0.0.1')).toBe('127.0.0.1');
    expect(sanitizeIpAddress('196.188.10.2, 10.0.0.1')).toBe('196.188.10.2');
    expect(sanitizeIpAddress('2001:db8::1')).toBe('2001:db8::1');
    expect(sanitizeIpAddress('not-an-ip:1234')).toBeNull();
    expect(sanitizeIpAddress(null)).toBeNull();
  });

  it('redacts sensitive fields recursively in change_metadata', () => {
    expect(
      redactAuditMetadata({
        preferredLanguage: 'am',
        password: 'plain',
        nested: {
          refreshToken: 'secret-token',
          attemptsInWindow: 11,
        },
      }),
    ).toEqual({
      preferredLanguage: 'am',
      password: '[REDACTED]',
      nested: {
        refreshToken: '[REDACTED]',
        attemptsInWindow: 11,
      },
    });
  });

  it('writes append-only rows using an explicit transaction when supplied', async () => {
    const execute = jest.fn().mockResolvedValue([]);
    const values = jest.fn().mockReturnValue({ execute });
    const insertInto = jest.fn().mockReturnValue({ values });
    const mockTrx = { insertInto } as unknown as Transaction<Database>;
    const mockDb = { db: {} } as unknown as DatabaseService;

    const service = new AuditLogService(mockDb);
    await service.record(
      {
        actorId: 'user-1',
        actorRole: 'PASSENGER',
        actionType: 'USER_LOGIN',
        targetEntityType: 'User',
        targetEntityId: 'user-1',
        ipAddress: '::ffff:10.0.0.5',
        metadata: { password: 'hidden', method: 'email' },
      },
      mockTrx,
    );

    expect(insertInto).toHaveBeenCalledWith('audit_logs');
    expect(values).toHaveBeenCalledWith({
      actor_id: 'user-1',
      actor_role: 'PASSENGER',
      operator_id: null,
      action_type: 'USER_LOGIN',
      target_entity_type: 'User',
      target_entity_id: 'user-1',
      ip_address: '10.0.0.5',
      change_metadata: { password: '[REDACTED]', method: 'email' },
    });
  });
});
