import type { Kysely } from 'kysely';
import type { AuthenticatedUser } from '../src/common/decorators/auth.decorators';
import { DomainException } from '../src/common/exceptions/domain.exception';
import type { DatabaseService } from '../src/database/database.service';
import type { Database } from '../src/database/database.types';
import type { AuditLogService } from '../src/modules/audit/audit-log.service';
import type { NotificationQueueService } from '../src/modules/notifications/notification-queue.service';
import { OfflineSyncService } from '../src/modules/verification/offline-sync.service';
import { assertVerifierCanAccessTrip } from '../src/modules/verification/utils/trip-access.util';

describe('OfflineSyncService & trip access guard', () => {
  it('blocks unassigned OPERATOR_STAFF with 403 STAFF_NOT_ASSIGNED_TO_TRIP', async () => {
    const fakeExecutor = {
      selectFrom: jest.fn().mockImplementation((table: string) => {
        if (table === 'trips') {
          return {
            selectAll: jest.fn().mockReturnThis(),
            where: jest.fn().mockReturnThis(),
            executeTakeFirst: jest
              .fn()
              .mockResolvedValue({ id: 'trip-1', operator_id: 'op-1' }),
          };
        }
        return {
          select: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          executeTakeFirst: jest.fn().mockResolvedValue(undefined),
        };
      }),
    } as unknown as Kysely<Database>;

    const staff: AuthenticatedUser = {
      sub: 'staff-unassigned',
      role: 'OPERATOR_STAFF',
      operatorId: 'op-1',
      operatorStatus: 'APPROVED',
    };

    await expect(
      assertVerifierCanAccessTrip(fakeExecutor, staff, 'trip-1'),
    ).rejects.toMatchObject({
      response: { code: 'STAFF_NOT_ASSIGNED_TO_TRIP' },
    });
  });

  it('rejects conflict resolutions with whitespace-only or too-short notes', async () => {
    const service = new OfflineSyncService(
      {} as DatabaseService,
      {} as NotificationQueueService,
      {} as AuditLogService,
    );

    await expect(
      service.resolveConflict('op-1', 'mgr-1', 'conflict-1', {
        resolutionOutcome: 'ACCEPTED_OPERATIONAL_ERROR',
        resolutionNote: '   ok ',
      }),
    ).rejects.toThrow(DomainException);
  });
});
