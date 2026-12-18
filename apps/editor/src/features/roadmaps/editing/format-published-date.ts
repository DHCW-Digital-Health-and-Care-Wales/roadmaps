import type { TFunction } from "i18next"

import { formatDateAndTime } from "@/i18n/format-date-time"

/**
 * Formats an ISO-8601 publication timestamp (`publishedAt`) as a localised calendar date
 * ("10 December 2026" / "10 Rhagfyr 2026") in the reader's time zone, or `undefined` when
 * absent or unparseable so callers fall back to date-free wording (STY-187 D10).
 */
export function formatPublishedDate(
  publishedAt: string | undefined,
  t: TFunction,
): string | undefined {
  if (!publishedAt) return undefined
  const ms = Date.parse(publishedAt)
  if (!Number.isFinite(ms)) return undefined
  return formatDateAndTime(ms, t).date
}
