import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Kysely,
  PostgresDialect,
  sql,
  type IsolationLevel,
  type Transaction,
} from 'kysely';
import { Pool, type PoolClient } from 'pg';
import type { Database } from './database.types';

/**
 * Manages the PostgreSQL connection pool, Kysely query builder, and ACID transactions.
 */
@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly pgPool: Pool;
  private readonly kysely: Kysely<Database>;

  constructor(private readonly configService: ConfigService) {
    const connectionString =
      this.configService.getOrThrow<string>('DATABASE_URL');

    this.pgPool = new Pool({
      connectionString,
      max: 20,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });

    this.kysely = new Kysely<Database>({
      dialect: new PostgresDialect({ pool: this.pgPool }),
    });
  }

  get db(): Kysely<Database> {
    return this.kysely;
  }

  get pool(): Pool {
    return this.pgPool;
  }

  /**
   * Executes a callback inside an ACID PostgreSQL transaction on a single dedicated client.
   */
  async withTransaction<T>(
    fn: (trx: Transaction<Database>) => Promise<T>,
    isolationLevel: IsolationLevel = 'read committed',
  ): Promise<T> {
    return this.kysely
      .transaction()
      .setIsolationLevel(isolationLevel)
      .execute(fn);
  }

  /**
   * Executes raw parameterized SQL inside an explicit BEGIN/COMMIT/ROLLBACK transaction.
   */
  async withRawTransaction<T>(
    fn: (client: PoolClient) => Promise<T>,
    isolationLevel: 'READ COMMITTED' | 'SERIALIZABLE' = 'READ COMMITTED',
  ): Promise<T> {
    const client = await this.pgPool.connect();
    try {
      await client.query(`BEGIN ISOLATION LEVEL ${isolationLevel}`);
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Checks PostgreSQL connectivity for readiness probes.
   */
  async ping(): Promise<{ ok: boolean; latencyMs: number }> {
    const startedAt = Date.now();
    await sql`SELECT 1`.execute(this.kysely);
    return {
      ok: true,
      latencyMs: Date.now() - startedAt,
    };
  }

  async onModuleDestroy(): Promise<void> {
    await this.kysely.destroy();
  }
}
