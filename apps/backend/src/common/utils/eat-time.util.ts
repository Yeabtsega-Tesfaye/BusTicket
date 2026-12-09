const EAT_OFFSET_MS = 3 * 60 * 60 * 1000;
const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * Formats an instant into an Ethiopia East Africa Time (`UTC+03:00`) ISO-8601 string
 * without relying on host OS timezone settings.
 */
export function formatEatIso(input: Date | string): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) {
    throw new TypeError('Invalid date supplied to formatEatIso');
  }

  const shifted = new Date(date.getTime() + EAT_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = pad2(shifted.getUTCMonth() + 1);
  const day = pad2(shifted.getUTCDate());
  const hours = pad2(shifted.getUTCHours());
  const minutes = pad2(shifted.getUTCMinutes());
  const seconds = pad2(shifted.getUTCSeconds());

  return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}+03:00`;
}

/**
 * Formats a `YYYY-MM-DD` date string in Ethiopia East Africa Time (`UTC+03:00`).
 */
export function currentEatDateString(now: Date = new Date()): string {
  return formatEatIso(now).slice(0, 10);
}

/**
 * Parses a calendar date `YYYY-MM-DD` in EAT (`UTC+03:00`) into the exact UTC half-open
 * interval `[startUtc, endUtc)` covering `[00:00:00+03:00, nextDay 00:00:00+03:00)`.
 */
export function eatDateRangeToUtc(dateStr: string): {
  startUtc: Date;
  endUtc: Date;
} {
  const match = DATE_ONLY_REGEX.exec(dateStr.trim());
  if (!match) {
    throw new TypeError(`Invalid EAT date string: ${dateStr}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  // Construct midnight UTC and validate calendar overflow (e.g. Feb 30).
  const check = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new TypeError(`Non-existent calendar date: ${dateStr}`);
  }

  const startUtc = new Date(check.getTime() - EAT_OFFSET_MS);
  const endUtc = new Date(startUtc.getTime() + 24 * 60 * 60 * 1000);
  return { startUtc, endUtc };
}
