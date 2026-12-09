import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DatabaseService } from '../../database/database.service';
import { TokenService } from '../../modules/auth/services/token.service';
import {
  IS_PUBLIC_KEY,
  type AuthenticatedRequest,
} from '../decorators/auth.decorators';
import { DomainException } from '../exceptions/domain.exception';

/**
 * Verifies Bearer JWTs and checks live user/operator status for immediate revocation (FR-018).
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokenService: TokenService,
    private readonly databaseService: DatabaseService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const rawAuthHeader = request.headers.authorization;
    const token = extractBearerToken(rawAuthHeader);

    if (!token) {
      throw new DomainException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Missing or malformed Bearer authorization header.',
      );
    }

    const claims = await this.tokenService.verifyAccessToken(token);

    const userRecord = await this.databaseService.db
      .selectFrom('users')
      .leftJoin('operators', 'operators.id', 'users.operator_id')
      .select([
        'users.id',
        'users.role',
        'users.status',
        'users.operator_id',
        'operators.status as operator_status',
      ])
      .where('users.id', '=', claims.sub)
      .executeTakeFirst();

    if (!userRecord) {
      throw new DomainException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'User account no longer exists.',
      );
    }

    if (
      (userRecord.role === 'OPERATOR_MANAGER' ||
        userRecord.role === 'OPERATOR_STAFF') &&
      (userRecord.operator_status === 'PENDING_APPROVAL' ||
        userRecord.operator_status === 'REJECTED')
    ) {
      throw new DomainException(
        HttpStatus.FORBIDDEN,
        'OPERATOR_NOT_APPROVED',
        'Operator onboarding application is not approved.',
      );
    }

    if (userRecord.status !== 'ACTIVE') {
      const code =
        userRecord.status === 'SUSPENDED'
          ? 'ACCOUNT_SUSPENDED'
          : userRecord.status === 'INACTIVE'
            ? 'ACCOUNT_INACTIVE'
            : 'ACCOUNT_NOT_VERIFIED';
      throw new DomainException(
        HttpStatus.FORBIDDEN,
        code,
        'User account is not active.',
      );
    }

    request.user = {
      sub: userRecord.id,
      role: userRecord.role,
      operatorId: userRecord.operator_id,
      operatorStatus: userRecord.operator_status,
    };

    return true;
  }
}

function extractBearerToken(header?: string): string | null {
  if (!header) {
    return null;
  }
  const parts = header.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0]?.toLowerCase() !== 'bearer') {
    return null;
  }
  return parts[1] && parts[1].length > 0 ? parts[1] : null;
}
