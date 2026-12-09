export interface AppEnvironment {
  NODE_ENV: 'development' | 'test' | 'production';
  PORT: number;
  CORS_ORIGINS: string;
  DATABASE_URL: string;
  JWT_ACCESS_SECRET: string;
  JWT_REFRESH_SECRET: string;
  JWT_ACCESS_TTL_SECONDS: number;
  JWT_REFRESH_TTL_DAYS: number;
  SMTP_HOST: string;
  SMTP_PORT: number;
  SMTP_FROM: string;
  HOLD_SWEEP_INTERVAL_MS: number;
  ED25519_PRIVATE_KEY_PEM: string;
  ED25519_PUBLIC_KEY_PEM: string;
  CHAPA_BASE_URL: string;
  CHAPA_SECRET_KEY: string;
  CHAPA_WEBHOOK_SECRET: string;
  FCM_PROJECT_ID: string;
  FCM_ACCESS_TOKEN: string;
  NOTIFICATION_WORKER_INTERVAL_MS: number;
  NOTIFICATION_RETRY_BASE_SECONDS: number;
}

function formatUnknownValue(value: unknown): string {
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return String(value);
  }
  return typeof value;
}

function readStringEnv(value: unknown, fallback: string): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : fallback;
  }
  return fallback;
}

function resolveProductionRequiredString(
  rawValue: unknown,
  nodeEnv: AppEnvironment['NODE_ENV'],
  devFallback: string,
  fieldName: string,
): string {
  if (typeof rawValue === 'string' && rawValue.trim().length > 0) {
    return rawValue.trim();
  }
  if (nodeEnv === 'production') {
    throw new Error(`${fieldName} must be configured in production.`);
  }
  return devFallback;
}

function parseIntegerInRange(
  rawValue: unknown,
  fallback: number,
  min: number,
  max: number,
  fieldName: string,
): number {
  if (rawValue === undefined || rawValue === '') {
    return fallback;
  }
  const parsed = Number(rawValue);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(
      `Invalid ${fieldName} configuration: ${formatUnknownValue(rawValue)}`,
    );
  }
  return parsed;
}

function resolveJwtSecret(
  rawSecret: unknown,
  nodeEnv: AppEnvironment['NODE_ENV'],
  fallback: string,
  fieldName: string,
): string {
  if (typeof rawSecret === 'string' && rawSecret.trim().length >= 16) {
    return rawSecret.trim();
  }
  if (nodeEnv === 'production') {
    throw new Error(
      `${fieldName} must be configured with at least 16 characters in production.`,
    );
  }
  return fallback;
}

function buildFallbackDatabaseUrl(config: Record<string, unknown>): string {
  const host = readStringEnv(config.POSTGRES_HOST, 'localhost');
  const port = parseIntegerInRange(
    config.POSTGRES_PORT,
    5432,
    1,
    65535,
    'POSTGRES_PORT',
  );
  const db = readStringEnv(config.POSTGRES_DB, 'busticket_ethiopia');
  const user = encodeURIComponent(
    readStringEnv(config.POSTGRES_USER, 'busticket'),
  );
  const password = encodeURIComponent(
    readStringEnv(config.POSTGRES_PASSWORD, 'busticket_dev_password'),
  );
  return `postgresql://${user}:${password}@${host}:${port}/${db}`;
}

/**
 * Validates process environment variables at NestJS bootstrap.
 */
export function validateEnv(config: Record<string, unknown>): AppEnvironment {
  const rawNodeEnv = readStringEnv(config.NODE_ENV, 'development');
  if (
    rawNodeEnv !== 'development' &&
    rawNodeEnv !== 'test' &&
    rawNodeEnv !== 'production'
  ) {
    throw new Error(`Invalid NODE_ENV: ${rawNodeEnv}`);
  }

  const port = parseIntegerInRange(config.PORT, 3000, 1, 65535, 'PORT');
  const corsOrigins = readStringEnv(
    config.CORS_ORIGINS,
    'http://localhost:5173,http://localhost:4173',
  );
  const rawDatabaseUrl = config.DATABASE_URL;
  const databaseUrl =
    typeof rawDatabaseUrl === 'string' && rawDatabaseUrl.trim().length > 0
      ? rawDatabaseUrl.trim()
      : buildFallbackDatabaseUrl(config);

  const jwtAccessSecret = resolveJwtSecret(
    config.JWT_ACCESS_SECRET,
    rawNodeEnv,
    'dev-jwt-access-secret-change-in-production',
    'JWT_ACCESS_SECRET',
  );
  const jwtRefreshSecret = resolveJwtSecret(
    config.JWT_REFRESH_SECRET,
    rawNodeEnv,
    'dev-jwt-refresh-secret-change-in-production',
    'JWT_REFRESH_SECRET',
  );

  return {
    NODE_ENV: rawNodeEnv,
    PORT: port,
    CORS_ORIGINS: corsOrigins,
    DATABASE_URL: databaseUrl,
    JWT_ACCESS_SECRET: jwtAccessSecret,
    JWT_REFRESH_SECRET: jwtRefreshSecret,
    JWT_ACCESS_TTL_SECONDS: parseIntegerInRange(
      config.JWT_ACCESS_TTL_SECONDS,
      900,
      60,
      900,
      'JWT_ACCESS_TTL_SECONDS',
    ),
    JWT_REFRESH_TTL_DAYS: parseIntegerInRange(
      config.JWT_REFRESH_TTL_DAYS,
      14,
      1,
      30,
      'JWT_REFRESH_TTL_DAYS',
    ),
    SMTP_HOST: readStringEnv(config.SMTP_HOST, 'localhost'),
    SMTP_PORT: parseIntegerInRange(
      config.SMTP_PORT,
      1025,
      1,
      65535,
      'SMTP_PORT',
    ),
    SMTP_FROM: readStringEnv(config.SMTP_FROM, 'no-reply@busticket.local'),
    HOLD_SWEEP_INTERVAL_MS: parseIntegerInRange(
      config.HOLD_SWEEP_INTERVAL_MS,
      15000,
      1000,
      60000,
      'HOLD_SWEEP_INTERVAL_MS',
    ),
    ED25519_PRIVATE_KEY_PEM: resolveProductionRequiredString(
      config.ED25519_PRIVATE_KEY_PEM,
      rawNodeEnv,
      '',
      'ED25519_PRIVATE_KEY_PEM',
    ),
    ED25519_PUBLIC_KEY_PEM: resolveProductionRequiredString(
      config.ED25519_PUBLIC_KEY_PEM,
      rawNodeEnv,
      '',
      'ED25519_PUBLIC_KEY_PEM',
    ),
    CHAPA_BASE_URL: readStringEnv(
      config.CHAPA_BASE_URL,
      'https://api.chapa.co/v1',
    ),
    CHAPA_SECRET_KEY: resolveProductionRequiredString(
      config.CHAPA_SECRET_KEY,
      rawNodeEnv,
      '',
      'CHAPA_SECRET_KEY',
    ),
    CHAPA_WEBHOOK_SECRET: resolveProductionRequiredString(
      config.CHAPA_WEBHOOK_SECRET,
      rawNodeEnv,
      'dev-chapa-webhook-secret-change-in-production',
      'CHAPA_WEBHOOK_SECRET',
    ),
    FCM_PROJECT_ID: readStringEnv(config.FCM_PROJECT_ID, ''),
    FCM_ACCESS_TOKEN: readStringEnv(config.FCM_ACCESS_TOKEN, ''),
    NOTIFICATION_WORKER_INTERVAL_MS: parseIntegerInRange(
      config.NOTIFICATION_WORKER_INTERVAL_MS,
      5000,
      1000,
      60000,
      'NOTIFICATION_WORKER_INTERVAL_MS',
    ),
    NOTIFICATION_RETRY_BASE_SECONDS: parseIntegerInRange(
      config.NOTIFICATION_RETRY_BASE_SECONDS,
      10,
      1,
      300,
      'NOTIFICATION_RETRY_BASE_SECONDS',
    ),
  };
}
