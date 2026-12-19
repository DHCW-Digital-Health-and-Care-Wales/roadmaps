import type { TFunction } from "i18next"

import type { SnapshotTimePrecision } from "@/domain/roadmap/roadmap-snapshot"
import { formatDateAndTime } from "@/i18n/format-date-time"

/**
 * Formats an ISO-8601 snapshot save timestamp in the reader's local time zone using
 * the editor's catalogue month names (e.g. `"18 November 2026, 14:20"` / `"18 Tachwedd
 * 2026, 14:20"`), expanding to seconds or milliseconds when `precision` requests it
 * to disambiguate colliding saves, or `undefined` when unparseable. Never fabricates a
 * contiguous version number (`STY-188` D2, D6, D12, `STY-229` D1).
 */
export function formatSnapshotTime(
  isoTimestamp: string | undefined,
  t: TFunction,
  precision: SnapshotTimePrecision = "minute",
): string | undefined {
  if (!isoTimestamp) return undefined
  const ms = Date.parse(isoTimestamp)
  if (!Number.isFinite(ms)) return undefined
  const { date, time: minuteTime } = formatDateAndTime(ms, t)
  if (precision === "minute") {
    return t("roadmaps.snapshots.dateTime", { date, time: minuteTime })
  }
  const moment = new Date(ms)
  const seconds = String(moment.getSeconds()).padStart(2, "0")
  if (precision === "second") {
    return t("roadmaps.snapshots.dateTime", {
      date,
      time: `${minuteTime}:${seconds}`,
    })
  }
  const millis = String(moment.getMilliseconds()).padStart(3, "0")
  return t("roadmaps.snapshots.dateTime", {
    date,
    time: `${minuteTime}:${seconds}.${millis}`,
  })
}
