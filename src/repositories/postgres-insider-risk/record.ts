export type RecordRow = {
  record: unknown;
};

export function readRecord<T>(row?: RecordRow): T | null {
  return row ? (row.record as T) : null;
}
