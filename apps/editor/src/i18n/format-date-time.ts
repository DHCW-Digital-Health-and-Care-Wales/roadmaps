import type { TFunction } from "i18next"

import { formatCalendarDate } from "./format-calendar-date"

/**
 * A moment (epoch ms) as its date written out in the language of `t` ("26 November
 * 2026") and its time on the reader's 24-hour clock ("09:14"), in the reader's own time
 * zone: the date's month names come from the catalogues, as `formatCalendarDate`'s do.
 */
export function formatDateAndTime(
  epochMs: number,
  t: TFunction,
): { readonly date: string; readonly time: string } {
  const moment = new Date(epochMs)
  const pad = (value: number) => String(value).padStart(2, "0")
  const calendarDate = `${String(moment.getFullYear())}-${pad(moment.getMonth() + 1)}-${pad(moment.getDate())}`
  return {
    // A date built from a real moment is always a calendar date.
    date: formatCalendarDate(calendarDate, t) ?? calendarDate,
    time: `${pad(moment.getHours())}:${pad(moment.getMinutes())}`,
  }
}
