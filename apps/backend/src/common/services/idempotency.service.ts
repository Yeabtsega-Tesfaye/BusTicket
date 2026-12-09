import { createHash } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import { DatabaseService } from '../../database/database.service';
import type { Database } from '../../database/database.types';
import { DomainException } from '../exceptions/domain.exception';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function canonicalizeJson(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeJson);
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      const entry = record[key];
      if (entry !== undefined) {
        sorted[key] = canonicalizeJson(entry);
      }
    }
    return sorted;
  }
  return value;
}

export function hashIdempotentRequest(
  method: string,
  path: string,
  payload: unknown,
): string {
  const normalized = canonicalizeJson({
    method: method.toUpperCase(),
    path,
    payload: payload ?? null,
  });
  return createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
}

export function normalizeIdempotencyKeyHeader(
  rawHeader?: string | string[],
): string | null {
  const first = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  if (first === undefined) {
    return null;
  }
  const trimmed = first.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (!UUID_REGEX.test(trimmed)) {
    throw new DomainException(
      HttpStatus.BAD_REQUEST,
      'VALIDATION_ERROR',
      'Idempotency-Key header must be a valid UUID.',
    );
  }
  return trimmed.toLowerCase();
}

export interface RunIdempotentParams {
  actorId: string;
  idempotencyKeyHeader?: string | string[];
  method: string;
  path: string;
  payload: unknown;
  successStatus: number;
  ttlSeconds?: number;
}

/**
 * Provides transactional PostgreSQL `Idempotency-Key` replay and payload-mismatch detection (`NFR-012`).
 */
@Injectable()
export class IdempotencyService {
  constructor(private readonly databaseService: DatabaseService) {}

  async runIdempotent<T>(
    params: RunIdempotentParams,
    handler: (trx: Transaction<Database>) => Promise<T>,
  ): Promise<T> {
    const normalizedKey = normalizeIdempotencyKeyHeader(
      params.idempotencyKeyHeader,
    );

    if (!normalizedKey) {
      return this.databaseService.withTransaction(handler);
    }

    const method = params.method.toUpperCase();
    const requestPath = params.path.slice(0, 255);
    const requestHash = hashIdempotentRequest(
      method,
      requestPath,
      params.payload,
    );
    const ttlSeconds = params.ttlSeconds ?? 86_400;
    const lockScope = `${params.actorId}:${normalizedKey}:${method}:${requestPath}`;

    return this.databaseService.withTransaction(async (trx) => {
      await sql`SELECT pg_advisory_xact_lock(hashtext(${lockScope}))`.execute(
        trx,
      );

      const now = new Date();
      const existing = await trx
        .selectFrom('idempotency_keys')
        .select(['id', 'request_hash', 'response_body', 'expires_at_utc'])
        .where('actor_id', '=', params.actorId)
        .where('idempotency_key', '=', normalizedKey)
        .where('request_method', '=', method)
        .where('request_path', '=', requestPath)
        .executeTakeFirst();

      if (existing) {
        if (existing.expires_at_utc > now) {
          if (existing.request_hash !== requestHash) {
            throw new DomainException(
              HttpStatus.CONFLICT,
              'IDEMPOTENCY_KEY_CONFLICT',
              'Idempotency-Key was already used with a different request payload.',
            );
          }
          return existing.response_body as unknown as T;
        }

        await trx
          .deleteFrom('idempotency_keys')
          .where('id', '=', existing.id)
          .execute();
      }

      const freshResult = await handler(trx);
      const serializedBody = JSON.parse(JSON.stringify(freshResult)) as Record<
        string,
        unknown
      >;
      const expiresAtUtc = new Date(now.getTime() + ttlSeconds * 1000);

      await trx
        .insertInto('idempotency_keys')
        .values({
          actor_id: params.actorId,
          idempotency_key: normalizedKey,
          request_method: method,
          request_path: requestPath,
          request_hash: requestHash,
          response_status: params.successStatus,
          response_body: serializedBody,
          created_at_utc: now,
          expires_at_utc: expiresAtUtc,
        })
        .execute();

      return freshResult;
    });
  }
}
