import type { AuthenticatedUser } from '../src/common/decorators/auth.decorators';
import { DomainException } from '../src/common/exceptions/domain.exception';
import type { DatabaseService } from '../src/database/database.service';
import type { AuditLogService } from '../src/modules/audit/audit-log.service';
import type { TicketCryptoService } from '../src/modules/tickets/ticket-crypto.service';
import {
  computeManifestChecksum,
  toBoundedRawTicketCode,
  VerificationService,
} from '../src/modules/verification/verification.service';

describe('VerificationService & helpers', () => {
  it('bounds raw QR inputs to 64 characters for database logging', () => {
    expect(toBoundedRawTicketCode('TKT-261209-A1B2C3')).toBe(
      'TKT-261209-A1B2C3',
    );
    const oversized = 'A'.repeat(280);
    const bounded = toBoundedRawTicketCode(oversized);
    expect(bounded.length).toBeLessThanOrEqual(64);
    expect(bounded.startsWith('RAW:')).toBe(true);
    expect(toBoundedRawTicketCode(oversized)).toBe(bounded);
  });

  it('produces deterministic manifest checksums for identical tickets', () => {
    const base = {
      tripId: 'trip-1',
      operatorId: 'op-1',
      departureTimeUtc: '2026-08-15T06:00:00.000Z',
      tickets: [
        {
          ticketId: 'TKT-260815-AAAAAA',
          travelerName: 'Abebe',
          seatLabel: '1A',
          status: 'ACTIVE' as const,
        },
      ],
    };
    expect(computeManifestChecksum(base)).toBe(computeManifestChecksum(base));
    expect(
      computeManifestChecksum({
        ...base,
        tickets: [{ ...base.tickets[0]!, status: 'USED' }],
      }),
    ).not.toBe(computeManifestChecksum(base));
  });

  it('rejects verify requests lacking both qrPayload and ticketId', async () => {
    const service = new VerificationService(
      {} as DatabaseService,
      {} as TicketCryptoService,
      {} as AuditLogService,
    );
    const staff: AuthenticatedUser = {
      sub: 'staff-1',
      role: 'OPERATOR_STAFF',
      operatorId: 'op-1',
      operatorStatus: 'APPROVED',
    };

    await expect(
      service.verifyTicketOnline(staff, 'trip-1', {
        qrPayload: '   ',
        ticketId: '',
      }),
    ).rejects.toThrow(DomainException);
  });
});
