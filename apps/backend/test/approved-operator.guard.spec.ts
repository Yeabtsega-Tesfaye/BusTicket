import { HttpStatus, type ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import {
  APPROVED_OPERATOR_KEY,
  IS_PUBLIC_KEY,
  type AuthenticatedRequest,
} from '../src/common/decorators/auth.decorators';
import { DomainException } from '../src/common/exceptions/domain.exception';
import { ApprovedOperatorGuard } from '../src/common/guards/approved-operator.guard';

function makeContext(req: Partial<AuthenticatedRequest>): ExecutionContext {
  return {
    getHandler: () => (() => undefined) as object,
    getClass: () => class DummyClass {},
    switchToHttp: () => ({
      getRequest: () => req,
    }),
  } as unknown as ExecutionContext;
}

describe('ApprovedOperatorGuard', () => {
  const reflector = {
    getAllAndOverride: jest.fn((key: string) => {
      if (key === IS_PUBLIC_KEY) {
        return false;
      }
      return key === APPROVED_OPERATOR_KEY;
    }),
  } as unknown as Reflector;

  const guard = new ApprovedOperatorGuard(reflector);

  it('allows APPROVED operators', () => {
    expect(
      guard.canActivate(
        makeContext({
          user: {
            sub: 'mgr-1',
            role: 'OPERATOR_MANAGER',
            operatorId: 'op-1',
            operatorStatus: 'APPROVED',
          },
        }),
      ),
    ).toBe(true);
  });

  it('blocks SUSPENDED operators with 403 OPERATOR_SUSPENDED (BR-008)', () => {
    try {
      guard.canActivate(
        makeContext({
          user: {
            sub: 'mgr-1',
            role: 'OPERATOR_MANAGER',
            operatorId: 'op-1',
            operatorStatus: 'SUSPENDED',
          },
        }),
      );
      fail('Expected DomainException');
    } catch (error) {
      expect(error).toBeInstanceOf(DomainException);
      expect((error as DomainException).getStatus()).toBe(HttpStatus.FORBIDDEN);
      expect((error as DomainException).getResponse()).toMatchObject({
        code: 'OPERATOR_SUSPENDED',
      });
    }
  });
});
