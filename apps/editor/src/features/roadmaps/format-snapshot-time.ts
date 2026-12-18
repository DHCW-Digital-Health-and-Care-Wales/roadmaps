import type { TFunction } from "i18next"

import { formatDateAndTime } from "@/i18n/format-date-time"

export interface FormatSnapshotTimeOptions {
  /** Include seconds (`HH:MM:SS`) when adjacent snapshots share the same minute (STY-188). */
  readonly includeSeconds?: boolean | undefined
}

function pad2(value: number): string {
  return String(value).padStart(2, "0")
}

/** Local minute bucket (`YYYY-MM-DDTHH:MM`) for detecting save-time ties across snapshots. */
function localMinuteBucket(isoTimestamp: string): string | undefined {
  const ms = Date.parse(isoTimestamp)
  if (!Number.isFinite(ms)) return undefined
  const moment = new Date(ms)
  return `${String(moment.getFullYear())}-${pad2(moment.getMonth() + 1)}-${pad2(moment.getDate())}T${pad2(moment.getHours())}:${pad2(moment.getMinutes())}`
}

/**
 * Formats an ISO-8601 snapshot save timestamp in the reader's local time zone using
 * the editor's catalogue month names (e.g. `"18 November 2026, 14:20"` / `"18 Tachwedd
 * 2026, 14:20"`), or `undefined` when unparseable. Never fabricates a contiguous
 * version number (`STY-188` D6, `STY-229` D1).
 */
export function formatSnapshotTime(
  isoTimestamp: string | undefined,
  t: TFunction,
  { includeSeconds = false }: FormatSnapshotTimeOptions = {},
): string | undefined {
  if (!isoTimestamp) return undefined
  const ms = Date.parse(isoTimestamp)
  if (!Number.isFinite(ms)) return undefined
  const { date, time } = formatDateAndTime(ms, t)
  const shownTime = includeSeconds
    ? `${time}:${pad2(new Date(ms).getSeconds())}`
    : time
  return t("roadmaps.snapshots.dateTime", { date, time: shownTime })
}

/**
 * Returns the subset of `timestamps` that share their local minute with at least one
 * other timestamp in the list, so `STY-188` can show seconds for minute collisions.
 */
export function timestampsWithMinuteTies(
  timestamps: readonly string[],
): ReadonlySet<string> {
  const counts = new Map<string, number>()
  const buckets = timestamps.map((timestamp) => {
    const bucket = localMinuteBucket(timestamp)
    if (bucket !== undefined) {
      counts.set(bucket, (counts.get(bucket) ?? 0) + 1)
    }
    return [timestamp, bucket] as const
  })
  const tied = new Set<string>()
  for (const [timestamp, bucket] of buckets) {
    if (bucket !== undefined && (counts.get(bucket) ?? 0) > 1) {
      tied.add(timestamp)
    }
  }
  return tied
}
