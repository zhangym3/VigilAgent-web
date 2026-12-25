/**
 * Local-timezone datetime formatters (avoids naive `.replace("T", " ").slice(0, 19)`
 * and `.toISOString().slice(0, 10)` which strip UTC offsets and drift by 8 hours in UTC+8).
 */

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function parseToLocalDate(raw: string | Date): Date | null {
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : raw;
  }
  const s = String(raw).trim();
  if (!s) return null;
  // Normalize space-separated naive timestamps ("YYYY-MM-DD HH:mm:ss") to ISO form
  // so browsers parse them consistently in local timezone.
  const hasTz = /(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(s);
  const normalized = hasTz ? s : s.replace(" ", "T");
  const dt = new Date(normalized);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export interface FormatLocalDateTimeOptions {
  includeSeconds?: boolean;
  includeYear?: boolean;
  empty?: string;
}

export function formatLocalDateTime(
  raw?: string | Date | null,
  opts?: FormatLocalDateTimeOptions
): string {
  const empty = opts?.empty ?? "—";
  if (raw === null || raw === undefined) return empty;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return empty;
    // Preserve pure calendar dates without UTC shift.
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return opts?.includeYear === false ? trimmed.slice(5) : trimmed;
    }
  }
  const dt = parseToLocalDate(raw);
  if (!dt) {
    return typeof raw === "string"
      ? raw.replace("T", " ").slice(0, opts?.includeSeconds === false ? 16 : 19)
      : empty;
  }
  const yearPart = opts?.includeYear === false ? "" : `${dt.getFullYear()}-`;
  const datePart = `${yearPart}${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
  const secPart = opts?.includeSeconds === false ? "" : `:${pad2(dt.getSeconds())}`;
  const timePart = `${pad2(dt.getHours())}:${pad2(dt.getMinutes())}${secPart}`;
  return `${datePart} ${timePart}`;
}

export function formatLocalTime(raw?: string | Date | null, empty = "—"): string {
  const emptyVal = empty;
  if (raw === null || raw === undefined) return emptyVal;
  if (typeof raw === "string" && !raw.trim()) return emptyVal;
  const dt = parseToLocalDate(raw);
  if (!dt) return emptyVal;
  return `${pad2(dt.getHours())}:${pad2(dt.getMinutes())}:${pad2(dt.getSeconds())}`;
}

export function formatLocalDate(raw?: string | Date | null, empty = "—"): string {
  if (raw === null || raw === undefined) return empty;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return empty;
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  }
  const dt = parseToLocalDate(raw);
  if (!dt) {
    return typeof raw === "string" ? raw.slice(0, 10) : empty;
  }
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
}
