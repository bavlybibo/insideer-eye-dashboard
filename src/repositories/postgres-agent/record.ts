export function readRecord<T>(row?: { record: unknown }): T | null {
  return row ? (row.record as T) : null;
}
