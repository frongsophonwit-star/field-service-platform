const FORMULA_PREFIX = /^[=+\-@\t\r]/;
export function sanitizeSheetCell(val: unknown): unknown {
  if (typeof val !== "string") return val;
  const trimmed = val.trim();
  return FORMULA_PREFIX.test(trimmed) ? `'${trimmed}` : trimmed;
}
export function sanitizeSheetRecord<T extends Record<string, unknown>>(rec: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rec)) {
    out[k] = typeof v === "object" && v !== null && !Array.isArray(v)
      ? sanitizeSheetRecord(v as Record<string, unknown>)
      : sanitizeSheetCell(v);
  }
  return out as T;
}
