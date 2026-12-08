import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Pool } from 'pg';
import { validateEnv } from '../config/env.validation';

function resolveMigrationsDir(): string {
  const candidates = [
    resolve(process.cwd(), '../../database/migrations'),
    resolve(process.cwd(), 'database/migrations'),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(
    `Could not locate database/migrations directory from ${process.cwd()}`,
  );
}

/**
 * Applies ordered raw .sql migrations inside PostgreSQL transactions and tracks checksums.
 */
async function runMigrations(): Promise<void> {
  const env = validateEnv(process.env);
  const migrationsDir = resolveMigrationsDir();
  const files = readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b));

  const pool = new Pool({ connectionString: env.DATABASE_URL });
  const client = await pool.connect();

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename        TEXT        PRIMARY KEY,
        checksum        TEXT        NOT NULL,
        applied_at_utc  TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const appliedRows = await client.query<{
      filename: string;
      checksum: string;
    }>('SELECT filename, checksum FROM schema_migrations');
    const appliedMap = new Map(
      appliedRows.rows.map((row) => [row.filename, row.checksum]),
    );

    for (const filename of files) {
      const sqlContent = readFileSync(resolve(migrationsDir, filename), 'utf8');
      const checksum = createHash('sha256').update(sqlContent).digest('hex');
      const existingChecksum = appliedMap.get(filename);

      if (existingChecksum) {
        if (existingChecksum !== checksum) {
          throw new Error(
            `Checksum mismatch on already-applied migration ${filename}. Never modify applied migrations.`,
          );
        }
        console.log(`[db:migrate] Skipping already applied: ${filename}`);
        continue;
      }

      if (filename === '0001_initial_schema.sql') {
        const baselineCheck = await client.query<{
          existing_users: string | null;
        }>("SELECT to_regclass('public.users')::text AS existing_users");
        if (baselineCheck.rows[0]?.existing_users) {
          await client.query(
            'INSERT INTO schema_migrations (filename, checksum) VALUES ($1, $2)',
            [filename, checksum],
          );
          console.log(
            `[db:migrate] Baselined pre-applied initial schema: ${filename}`,
          );
          continue;
        }
      }

      console.log(`[db:migrate] Applying ${filename}...`);
      await client.query('BEGIN');
      try {
        await client.query(sqlContent);
        await client.query(
          'INSERT INTO schema_migrations (filename, checksum) VALUES ($1, $2)',
          [filename, checksum],
        );
        await client.query('COMMIT');
        console.log(`[db:migrate] Applied ${filename}`);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }
  } finally {
    client.release();
    await pool.end();
  }
}

runMigrations().catch((error: unknown) => {
  console.error('[db:migrate] Failed:', error);
  process.exit(1);
});
