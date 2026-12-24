import type { TFunction } from "i18next"

import { formatDateAndTime } from "@/i18n/format-date-time"

/**
 * Formats an ISO-8601 timestamp, such as when a roadmap was published or a list's entry
 * retired, as a localised calendar date ("10 December 2026" / "10 Rhagfyr 2026") in the
 * reader's time zone, or `undefined` when absent or unparseable so callers fall back to
 * date-free wording.
 */
export function formatTimestampDate(
  timestamp: string | undefined,
  t: TFunction,
): string | undefined {
  if (!timestamp) return undefined
  const ms = Date.parse(timestamp)
  if (!Number.isFinite(ms)) return undefined
  return formatDateAndTime(ms, t).date
}
