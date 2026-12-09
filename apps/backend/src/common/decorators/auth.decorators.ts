import {
  createParamDecorator,
  SetMetadata,
  type ExecutionContext,
} from '@nestjs/common';
import type { OperatorStatus, UserRole } from '../../database/database.types';
import type { RequestWithId } from '../middleware/request-id.middleware';

export const IS_PUBLIC_KEY = 'bte:isPublic';
export const ROLES_KEY = 'bte:roles';
export const TENANT_SCOPED_KEY = 'bte:tenantScoped';
export const APPROVED_OPERATOR_KEY = 'bte:requireApprovedOperator';

export interface AuthenticatedUser {
  sub: string;
  role: UserRole;
  operatorId: string | null;
  operatorStatus: OperatorStatus | null;
}

export interface AuthenticatedRequest extends RequestWithId {
  user?: AuthenticatedUser;
  tenantOperatorId?: string;
}

/**
 * Marks a route or controller as publicly accessible without a Bearer JWT.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/**
 * Restricts route access to callers holding one of the allowed UserRole values (BR-003).
 */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

/**
 * Enforces multi-operator tenant isolation from the verified JWT operatorId (BR-005).
 */
export const TenantScoped = () => SetMetadata(TENANT_SCOPED_KEY, true);

/**
 * Blocks SUSPENDED or unapproved operators from mutating fleet, route, or trip state (BR-004, BR-008).
 */
export const RequireApprovedOperator = () =>
  SetMetadata(APPROVED_OPERATOR_KEY, true);

/**
 * Injects the authenticated user claims bound by JwtAuthGuard.
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!req.user) {
      throw new Error('Authenticated user missing on request context.');
    }
    return req.user;
  },
);

/**
 * Injects the authoritative operatorId derived strictly by TenantIsolationGuard.
 */
export const TenantOperatorId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!req.tenantOperatorId) {
      throw new Error('Tenant operatorId missing on request context.');
    }
    return req.tenantOperatorId;
  },
);
