import { isIP } from 'node:net';
import { Injectable } from '@nestjs/common';
import type { Transaction } from 'kysely';
import { DatabaseService } from '../../database/database.service';
import type { Database, UserRole } from '../../database/database.types';

export interface AuditLogEntryInput {
  actorId?: string | null;
  actorRole?: UserRole | null;
  operatorId?: string | null;
  actionType: string;
  targetEntityType: string;
  targetEntityId?: string | null;
  ipAddress?: string | null;
  metadata?: Record<string, unknown>;
}

const SENSITIVE_KEY_PATTERN =
  /password|token|secret|authorization|otp|verificationCode|resetCode|codeHash/i;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Normalizes and validates client IP strings for PostgreSQL INET storage.
 */
export function sanitizeIpAddress(rawIp?: string | null): string | null {
  if (!rawIp) {
    return null;
  }
  const firstHop = rawIp.split(',')[0]?.trim() ?? '';
  if (!firstHop) {
    return null;
  }
  const candidate = firstHop.startsWith('::ffff:')
    ? firstHop.slice(7)
    : firstHop;
  return isIP(candidate) !== 0 ? candidate : null;
}

/**
 * Redacts sensitive credential and token keys before writing JSONB audit metadata.
 */
export function redactAuditMetadata(
  input: Record<string, unknown>,
): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      sanitized[key] = '[REDACTED]';
      continue;
    }
    if (isPlainRecord(value)) {
      sanitized[key] = redactAuditMetadata(value);
      continue;
    }
    sanitized[key] = value;
  }
  return sanitized;
}

/**
 * Append-only audit log writer. Exposes zero update or delete operations (BR-073, FR-102).
 */
@Injectable()
export class AuditLogService {
  constructor(private readonly databaseService: DatabaseService) {}

  /**
   * Appends a structured immutable row to audit_logs, participating in trx when provided.
   */
  async record(
    entry: AuditLogEntryInput,
    trx?: Transaction<Database>,
  ): Promise<void> {
    const executor = trx ?? this.databaseService.db;
    const sanitizedMetadata = entry.metadata
      ? redactAuditMetadata(entry.metadata)
      : {};

    await executor
      .insertInto('audit_logs')
      .values({
        actor_id: entry.actorId ?? null,
        actor_role: entry.actorRole ?? null,
        operator_id: entry.operatorId ?? null,
        action_type: entry.actionType,
        target_entity_type: entry.targetEntityType,
        target_entity_id: entry.targetEntityId ?? null,
        ip_address: sanitizeIpAddress(entry.ipAddress),
        change_metadata: sanitizedMetadata,
      })
      .execute();
  }
}
