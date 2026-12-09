const FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;

export type CsvCellValue = string | number | boolean | null | undefined;

/**
 * Formats and escapes a single CSV cell per RFC 4180 while neutralizing spreadsheet formula injection.
 */
export function formatCsvCell(value: CsvCellValue): string {
  if (value === null || value === undefined) {
    return '';
  }

  let text: string;
  if (typeof value === 'string') {
    text = FORMULA_PREFIX_REGEX.test(value) ? `'${value}` : value;
  } else if (typeof value === 'number') {
    text = Number.isFinite(value) ? String(value) : '';
  } else {
    text = value ? 'true' : 'false';
  }

  if (/[",\r\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

/**
 * Serializes headers and tabular rows into a UTF-8 RFC 4180 CSV buffer.
 */
export function buildCsvBuffer(
  headers: readonly string[],
  rows: readonly (readonly CsvCellValue[])[],
): Buffer {
  const lines = [
    headers.map(formatCsvCell).join(','),
    ...rows.map((row) => row.map(formatCsvCell).join(',')),
  ];
  return Buffer.from(`${lines.join('\r\n')}\r\n`, 'utf8');
}
