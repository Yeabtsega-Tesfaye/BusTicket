import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  IS_PUBLIC_KEY,
  TENANT_SCOPED_KEY,
  type AuthenticatedRequest,
} from '../decorators/auth.decorators';
import { DomainException } from '../exceptions/domain.exception';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readSuppliedOperatorIds(request: AuthenticatedRequest): string[] {
  const candidates: unknown[] = [];

  if (isRecord(request.params)) {
    candidates.push(request.params.operatorId, request.params.operator_id);
  }
  if (isRecord(request.query)) {
    candidates.push(request.query.operatorId, request.query.operator_id);
  }
  if (isRecord(request.body)) {
    candidates.push(request.body.operatorId, request.body.operator_id);
  }

  return candidates.filter(
    (item): item is string => typeof item === 'string' && item.trim().length > 0,
  );
}

/**
 * Derives authoritative operatorId from verified JWT claims and rejects cross-tenant spoofing (BR-005).
 */
@Injectable()
export class TenantIsolationGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const isTenantScoped = this.reflector.getAllAndOverride<boolean>(
      TENANT_SCOPED_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!isTenantScoped) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;

    if (
      !user ||
      (user.role !== 'OPERATOR_MANAGER' && user.role !== 'OPERATOR_STAFF') ||
      !user.operatorId
    ) {
      throw new DomainException(
        HttpStatus.FORBIDDEN,
        'CROSS_TENANT_ACCESS',
        'A valid operator tenant context is required.',
      );
    }

    const suppliedIds = readSuppliedOperatorIds(request);
    for (const supplied of suppliedIds) {
      if (supplied.trim() !== user.operatorId) {
        throw new DomainException(
          HttpStatus.FORBIDDEN,
          'CROSS_TENANT_ACCESS',
          'Cross-tenant operator access is prohibited.',
        );
      }
    }

    request.tenantOperatorId = user.operatorId;
    return true;
  }
}
