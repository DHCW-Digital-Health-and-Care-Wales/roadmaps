import type { TFunction } from "i18next"

import { formatDateAndTime } from "@/i18n/format-date-time"

/**
 * Formats an ISO-8601 snapshot save timestamp in the reader's local time zone using
 * the editor's catalogue month names (e.g. `"18 November 2026, 14:20"` / `"18 Tachwedd
 * 2026, 14:20"`), or `undefined` when unparseable. Never fabricates a contiguous
 * version number (`STY-188` D6, `STY-229` D1).
 */
export function formatSnapshotTime(
  isoTimestamp: string | undefined,
  t: TFunction,
): string | undefined {
  if (!isoTimestamp) return undefined
  const ms = Date.parse(isoTimestamp)
  if (!Number.isFinite(ms)) return undefined
  const { date, time } = formatDateAndTime(ms, t)
  return t("roadmaps.snapshots.dateTime", { date, time })
}
