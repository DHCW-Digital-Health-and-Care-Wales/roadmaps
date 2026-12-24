import { describe, expect, it } from "vitest"

import { createI18n } from "@/i18n"

import { formatTimestampDate } from "./format-timestamp-date"

describe("formatTimestampDate", () => {
  it.each([
    { language: "en" as const, expected: "10 December 2026" },
    { language: "cy" as const, expected: "10 Rhagfyr 2026" },
  ])(
    "formats a valid ISO-8601 timestamp in $language",
    ({ language, expected }) => {
      const i18n = createI18n({ language })
      expect(formatTimestampDate("2026-12-10T12:00:00Z", i18n.t)).toBe(expected)
    },
  )

  it.each([
    { label: "undefined", value: undefined },
    { label: "empty string", value: "" },
    { label: "unparseable text", value: "not-a-date" },
  ])("returns undefined for $label without Invalid Date", ({ value }) => {
    const i18n = createI18n({ language: "en" })
    expect(formatTimestampDate(value, i18n.t)).toBeUndefined()
  })
})
