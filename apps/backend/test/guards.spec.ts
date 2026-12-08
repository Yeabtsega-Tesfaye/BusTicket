import { HttpStatus, type ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import {
  IS_PUBLIC_KEY,
  ROLES_KEY,
  TENANT_SCOPED_KEY,
  type AuthenticatedRequest,
} from '../src/common/decorators/auth.decorators';
import { DomainException } from '../src/common/exceptions/domain.exception';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import { RolesGuard } from '../src/common/guards/roles.guard';
import { TenantIsolationGuard } from '../src/common/guards/tenant-isolation.guard';
import type { DatabaseService } from '../src/database/database.service';
import type { TokenService } from '../src/modules/auth/services/token.service';

function makeContext(
  req: Partial<AuthenticatedRequest>,
): ExecutionContext {
  return {
    getHandler: () => (() => undefined) as object,
    getClass: () => class DummyClass {},
    switchToHttp: () => ({
      getRequest: () => req,
    }),
  } as unknown as ExecutionContext;
}

describe('Security Guards (JwtAuthGuard, RolesGuard, TenantIsolationGuard)', () => {
  describe('JwtAuthGuard', () => {
    function createMockDb(record: Record<string, unknown> | undefined) {
      const executeTakeFirst = jest.fn().mockResolvedValue(record);
      const where = jest.fn().mockReturnValue({ executeTakeFirst });
      const select = jest.fn().mockReturnValue({ where });
      const leftJoin = jest.fn().mockReturnValue({ select });
      const selectFrom = jest.fn().mockReturnValue({ leftJoin });
      return { db: { selectFrom } } as unknown as DatabaseService;
    }

    it('bypasses authentication on @Public routes', async () => {
      const reflector = {
        getAllAndOverride: jest.fn((key: string) => key === IS_PUBLIC_KEY),
      } as unknown as Reflector;
      const guard = new JwtAuthGuard(
        reflector,
        {} as TokenService,
        {} as DatabaseService,
      );

      await expect(guard.canActivate(makeContext({ headers: {} }))).resolves.toBe(
        true,
      );
    });

    it('rejects missing Bearer header with 401 UNAUTHORIZED', async () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockReturnValue(false),
      } as unknown as Reflector;
      const guard = new JwtAuthGuard(
        reflector,
        {} as TokenService,
        {} as DatabaseService,
      );

      await expect(guard.canActivate(makeContext({ headers: {} }))).rejects.toThrow(
        DomainException,
      );
    });

    it('immediately blocks deactivated staff tokens with 403 ACCOUNT_INACTIVE (FR-018)', async () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockReturnValue(false),
      } as unknown as Reflector;
      const tokenService = {
        verifyAccessToken: jest.fn().mockResolvedValue({
          sub: 'staff-1',
          role: 'OPERATOR_STAFF',
          operatorId: 'op-1',
        }),
      } as unknown as TokenService;
      const db = createMockDb({
        id: 'staff-1',
        role: 'OPERATOR_STAFF',
        status: 'INACTIVE',
        operator_id: 'op-1',
        operator_status: 'APPROVED',
      });
      const guard = new JwtAuthGuard(reflector, tokenService, db);

      try {
        await guard.canActivate(
          makeContext({ headers: { authorization: 'Bearer valid.jwt' } }),
        );
        fail('Expected DomainException');
      } catch (err) {
        expect(err).toBeInstanceOf(DomainException);
        expect((err as DomainException).getStatus()).toBe(HttpStatus.FORBIDDEN);
        expect((err as DomainException).getResponse()).toMatchObject({
          code: 'ACCOUNT_INACTIVE',
        });
      }
    });

    it('allows SUSPENDED operator manager login/access for BR-008 fulfillment while blocking PENDING_APPROVAL', async () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockReturnValue(false),
      } as unknown as Reflector;
      const tokenService = {
        verifyAccessToken: jest.fn().mockResolvedValue({
          sub: 'mgr-1',
          role: 'OPERATOR_MANAGER',
          operatorId: 'op-1',
        }),
      } as unknown as TokenService;

      const suspendedDb = createMockDb({
        id: 'mgr-1',
        role: 'OPERATOR_MANAGER',
        status: 'ACTIVE',
        operator_id: 'op-1',
        operator_status: 'SUSPENDED',
      });
      const suspendedReq: Partial<AuthenticatedRequest> = {
        headers: { authorization: 'Bearer valid.jwt' },
      };
      await expect(
        new JwtAuthGuard(reflector, tokenService, suspendedDb).canActivate(
          makeContext(suspendedReq),
        ),
      ).resolves.toBe(true);
      expect(suspendedReq.user?.operatorStatus).toBe('SUSPENDED');

      const pendingDb = createMockDb({
        id: 'mgr-1',
        role: 'OPERATOR_MANAGER',
        status: 'ACTIVE',
        operator_id: 'op-1',
        operator_status: 'PENDING_APPROVAL',
      });
      await expect(
        new JwtAuthGuard(reflector, tokenService, pendingDb).canActivate(
          makeContext({ headers: { authorization: 'Bearer valid.jwt' } }),
        ),
      ).rejects.toThrow(DomainException);
    });
  });

  describe('RolesGuard', () => {
    it('enforces @Roles metadata and rejects unauthorized roles with 403 FORBIDDEN_ROLE', () => {
      const reflector = {
        getAllAndOverride: jest.fn((key: string) =>
          key === ROLES_KEY ? ['SYSTEM_ADMIN'] : false,
        ),
      } as unknown as Reflector;
      const guard = new RolesGuard(reflector);

      expect(() =>
        guard.canActivate(
          makeContext({
            user: {
              sub: 'u-1',
              role: 'PASSENGER',
              operatorId: null,
              operatorStatus: null,
            },
          }),
        ),
      ).toThrow(DomainException);
    });
  });

  describe('TenantIsolationGuard', () => {
    it('rejects cross-tenant operatorId spoofing and binds verified JWT operatorId', () => {
      const reflector = {
        getAllAndOverride: jest.fn((key: string) =>
          key === TENANT_SCOPED_KEY ? true : false,
        ),
      } as unknown as Reflector;
      const guard = new TenantIsolationGuard(reflector);

      expect(() =>
        guard.canActivate(
          makeContext({
            user: {
              sub: 'mgr-1',
              role: 'OPERATOR_MANAGER',
              operatorId: 'op-A',
              operatorStatus: 'APPROVED',
            },
            body: { operatorId: 'op-B' },
          }),
        ),
      ).toThrow(DomainException);

      const validReq: Partial<AuthenticatedRequest> = {
        user: {
          sub: 'mgr-1',
          role: 'OPERATOR_MANAGER',
          operatorId: 'op-A',
          operatorStatus: 'APPROVED',
        },
        query: {},
        body: {},
      };
      expect(guard.canActivate(makeContext(validReq))).toBe(true);
      expect(validReq.tenantOperatorId).toBe('op-A');
    });
  });
});
