interface PgErrorLike {
  code?: unknown;
  constraint?: unknown;
}

/**
 * Checks whether an error is a PostgreSQL unique constraint violation (SQLSTATE 23505).
 */
export function isPgUniqueViolation(
  error: unknown,
  constraintName?: string,
): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const pgErr = error as PgErrorLike;
  if (pgErr.code !== '23505') {
    return false;
  }
  return constraintName ? pgErr.constraint === constraintName : true;
}

/**
 * Checks whether an error is a PostgreSQL foreign-key violation (SQLSTATE 23503).
 */
export function isPgForeignKeyViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  return (error as PgErrorLike).code === '23503';
}

/**
 * Checks whether an error is a PostgreSQL exclusion constraint violation (SQLSTATE 23P01),
 * e.g. overlapping bus trip schedules enforced by `excl_bus_no_overlapping_trips`.
 */
export function isPgExclusionViolation(
  error: unknown,
  constraintName?: string,
): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const pgErr = error as PgErrorLike;
  if (pgErr.code !== '23P01') {
    return false;
  }
  return constraintName ? pgErr.constraint === constraintName : true;
}
