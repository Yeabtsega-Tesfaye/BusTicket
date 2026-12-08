import { HttpStatus, Injectable } from '@nestjs/common';
import { DomainException } from '../../../common/exceptions/domain.exception';
import { AuditLogService } from '../../audit/audit-log.service';

interface RateBucket {
  timestamps: number[];
}

export interface RateCheckContext {
  action: 'LOGIN' | 'REGISTER' | 'VERIFY' | 'PASSWORD_RECOVERY';
  ipAddress?: string | null;
  identifier?: string;
  matchedUserId?: string | null;
  matchedOperatorId?: string | null;
}

const DEFAULT_WINDOW_MS = 60_000;
const DEFAULT_MAX_ATTEMPTS = 10;

/**
 * Enforces sliding-window rate limits (<= 10 req/min) across public auth routes (NFR-005).
 */
@Injectable()
export class AuthRateLimitService {
  private readonly buckets = new Map<string, RateBucket>();
  private readonly windowMs = DEFAULT_WINDOW_MS;
  private readonly maxAttempts = DEFAULT_MAX_ATTEMPTS;

  constructor(private readonly auditLogService: AuditLogService) {}

  /**
   * Enforces <= 10 req/min per IP and normalized identifier; logs FAILED_LOGIN_BURST on LOGIN overflow.
   */
  async consumeAttemptOrThrow(context: RateCheckContext): Promise<void> {
    const now = Date.now();
    const keys = this.buildKeys(context);

    let maxCount = 0;
    for (const key of keys) {
      const bucket = this.pruneAndGet(key, now);
      if (bucket.timestamps.length > maxCount) {
        maxCount = bucket.timestamps.length;
      }
    }

    if (maxCount >= this.maxAttempts) {
      if (context.action === 'LOGIN') {
        await this.auditLogService.record({
          actorId: context.matchedUserId ?? null,
          actorRole: null,
          operatorId: context.matchedOperatorId ?? null,
          actionType: 'FAILED_LOGIN_BURST',
          targetEntityType: 'AuthSession',
          targetEntityId: context.matchedUserId ?? null,
          ipAddress: context.ipAddress,
          metadata: {
            attemptsInWindow: maxCount + 1,
            windowSeconds: this.windowMs / 1000,
            identifierMasked: context.identifier
              ? maskIdentifier(context.identifier)
              : null,
          },
        });
      }

      throw new DomainException(
        HttpStatus.TOO_MANY_REQUESTS,
        'RATE_LIMIT_EXCEEDED',
        'Too many authentication requests. Please try again in one minute.',
      );
    }

    for (const key of keys) {
      const bucket = this.pruneAndGet(key, now);
      bucket.timestamps.push(now);
    }
  }

  /**
   * Clears login rate-limit buckets after successful authentication.
   */
  clearLoginAttempts(
    ipAddress: string | null | undefined,
    identifier: string,
  ): void {
    const keys = this.buildKeys({
      action: 'LOGIN',
      ipAddress,
      identifier,
    });
    for (const key of keys) {
      this.buckets.delete(key);
    }
  }

  /**
   * Clears all rate-limit counters (intended for isolated test suites).
   */
  resetAll(): void {
    this.buckets.clear();
  }

  private buildKeys(context: RateCheckContext): string[] {
    const keys: string[] = [];
    const ip = context.ipAddress?.trim() || 'unknown-ip';
    keys.push(`${context.action}:ip:${ip}`);
    if (context.identifier && context.identifier.trim().length > 0) {
      keys.push(
        `${context.action}:id:${context.identifier.trim().toLowerCase()}`,
      );
    }
    return keys;
  }

  private pruneAndGet(key: string, now: number): RateBucket {
    const existing = this.buckets.get(key) ?? { timestamps: [] };
    const cutoff = now - this.windowMs;
    existing.timestamps = existing.timestamps.filter((ts) => ts > cutoff);
    this.buckets.set(key, existing);
    return existing;
  }
}

function maskIdentifier(identifier: string): string {
  const trimmed = identifier.trim();
  if (trimmed.length <= 4) {
    return '***';
  }
  return `${trimmed.slice(0, 2)}***${trimmed.slice(-2)}`;
}
