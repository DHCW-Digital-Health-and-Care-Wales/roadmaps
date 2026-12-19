import type { TFunction } from "i18next"

import type { RoadmapSnapshotMetadata } from "@/domain/roadmap/roadmap-snapshot"
import { formatDateAndTime } from "@/i18n/format-date-time"

/** Display precision needed to disambiguate colliding local save times (`STY-188` D2, D12). */
export type SnapshotTimePrecision = "minute" | "second" | "millisecond"

interface LocalTimeParts {
  readonly minuteKey: string
  readonly secondKey: string
  readonly seconds: string
  readonly millis: string
}

/** Shared local-time breakdown so tie detection and timestamp formatting always agree. */
function localTimeParts(ms: number): LocalTimeParts {
  const moment = new Date(ms)
  const seconds = String(moment.getSeconds()).padStart(2, "0")
  const millis = String(moment.getMilliseconds()).padStart(3, "0")
  const minuteKey = `${String(moment.getFullYear())}-${String(moment.getMonth())}-${String(moment.getDate())}-${String(moment.getHours())}-${String(moment.getMinutes())}`
  return {
    minuteKey,
    secondKey: `${minuteKey}-${seconds}`,
    seconds,
    millis,
  }
}

/**
 * Chooses the display time precision for each loaded snapshot so versions saved in
 * the same displayed local minute expand to seconds, and versions in the same local
 * second expand to milliseconds — never fabricating contiguous version numbers
 * (`STY-188` D2, D12).
 */
export function snapshotTimePrecisions(
  snapshots: readonly Pick<RoadmapSnapshotMetadata, "id" | "createdAt">[],
): ReadonlyMap<string, SnapshotTimePrecision> {
  const minuteCounts = new Map<string, number>()
  const secondCounts = new Map<string, number>()
  const parsed = new Map<string, LocalTimeParts>()

  for (const snapshot of snapshots) {
    const ms = Date.parse(snapshot.createdAt)
    if (!Number.isFinite(ms)) continue
    const parts = localTimeParts(ms)
    parsed.set(snapshot.id, parts)
    minuteCounts.set(
      parts.minuteKey,
      (minuteCounts.get(parts.minuteKey) ?? 0) + 1,
    )
    secondCounts.set(
      parts.secondKey,
      (secondCounts.get(parts.secondKey) ?? 0) + 1,
    )
  }

  const precisions = new Map<string, SnapshotTimePrecision>()
  for (const snapshot of snapshots) {
    const parts = parsed.get(snapshot.id)
    if (!parts) {
      precisions.set(snapshot.id, "minute")
      continue
    }
    if ((secondCounts.get(parts.secondKey) ?? 0) > 1) {
      precisions.set(snapshot.id, "millisecond")
    } else if ((minuteCounts.get(parts.minuteKey) ?? 0) > 1) {
      precisions.set(snapshot.id, "second")
    } else {
      precisions.set(snapshot.id, "minute")
    }
  }
  return precisions
}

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
  const { seconds, millis } = localTimeParts(ms)
  if (precision === "second") {
    return t("roadmaps.snapshots.dateTime", {
      date,
      time: `${minuteTime}:${seconds}`,
    })
  }
  return t("roadmaps.snapshots.dateTime", {
    date,
    time: `${minuteTime}:${seconds}.${millis}`,
  })
}
