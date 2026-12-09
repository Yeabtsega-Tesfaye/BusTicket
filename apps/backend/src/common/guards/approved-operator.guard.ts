import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  APPROVED_OPERATOR_KEY,
  IS_PUBLIC_KEY,
  type AuthenticatedRequest,
} from '../decorators/auth.decorators';
import { DomainException } from '../exceptions/domain.exception';

/**
 * Ensures operator-scoped mutations are performed only by APPROVED operators (BR-004, BR-008).
 */
@Injectable()
export class ApprovedOperatorGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const requiresApproved = this.reflector.getAllAndOverride<boolean>(
      APPROVED_OPERATOR_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!requiresApproved) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const operatorStatus = request.user?.operatorStatus;

    if (operatorStatus === 'SUSPENDED') {
      throw new DomainException(
        HttpStatus.FORBIDDEN,
        'OPERATOR_SUSPENDED',
        'Suspended operators cannot modify fleet, routes, or publish new trips.',
      );
    }

    if (operatorStatus !== 'APPROVED') {
      throw new DomainException(
        HttpStatus.FORBIDDEN,
        'OPERATOR_NOT_APPROVED',
        'Operator must be approved before performing this action.',
      );
    }

    return true;
  }
}
