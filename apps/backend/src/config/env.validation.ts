export interface AppEnvironment {
  NODE_ENV: 'development' | 'test' | 'production';
  PORT: number;
  CORS_ORIGINS: string;
  DATABASE_URL: string;
}

function parsePositivePort(rawPort: unknown): number {
  if (rawPort === undefined || rawPort === '') {
    return 3000;
  }
  const parsed = Number(rawPort);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error(`Invalid PORT configuration: ${String(rawPort)}`);
  }
  return parsed;
}

function buildFallbackDatabaseUrl(config: Record<string, unknown>): string {
  const host = String(config.POSTGRES_HOST ?? 'localhost');
  const port = parsePositivePort(config.POSTGRES_PORT ?? 5432);
  const db = String(config.POSTGRES_DB ?? 'busticket_ethiopia');
  const user = encodeURIComponent(String(config.POSTGRES_USER ?? 'busticket'));
  const password = encodeURIComponent(
    String(config.POSTGRES_PASSWORD ?? 'busticket_dev_password'),
  );
  return `postgresql://${user}:${password}@${host}:${port}/${db}`;
}

/**
 * Validates process environment variables at NestJS bootstrap.
 */
export function validateEnv(config: Record<string, unknown>): AppEnvironment {
  const rawNodeEnv = String(config.NODE_ENV ?? 'development');
  if (
    rawNodeEnv !== 'development' &&
    rawNodeEnv !== 'test' &&
    rawNodeEnv !== 'production'
  ) {
    throw new Error(`Invalid NODE_ENV: ${rawNodeEnv}`);
  }

  const port = parsePositivePort(config.PORT);
  const corsOrigins = String(
    config.CORS_ORIGINS ?? 'http://localhost:5173,http://localhost:4173',
  );
  const rawDatabaseUrl = config.DATABASE_URL;
  const databaseUrl =
    typeof rawDatabaseUrl === 'string' && rawDatabaseUrl.trim().length > 0
      ? rawDatabaseUrl.trim()
      : buildFallbackDatabaseUrl(config);

  return {
    NODE_ENV: rawNodeEnv,
    PORT: port,
    CORS_ORIGINS: corsOrigins,
    DATABASE_URL: databaseUrl,
  };
}
