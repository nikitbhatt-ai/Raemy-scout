/** Columns exported to CSV, in order. */
export const EXPORT_COLUMNS = [
  'place_id',
  'name',
  'area',
  'phone',
  'website',
  'rating',
  'rating_count',
  'weekend_status',
  'gap_priority',
  'sub_vertical',
  'owner_name',
  'email',
  'instagram_handle',
  'enrichment_confidence',
  'status',
  'source',
  'created_at',
] as const;

/** Serializes prospect rows to CSV (RFC-4180 quoting). */
export function toCsv(rows: Record<string, unknown>[]): string {
  const header = EXPORT_COLUMNS.join(',');
  const lines = rows.map((row) =>
    EXPORT_COLUMNS.map((col) => csvCell(row[col])).join(','),
  );
  return [header, ...lines].join('\r\n');
}

function csvCell(value: unknown): string {
  if (value == null) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
