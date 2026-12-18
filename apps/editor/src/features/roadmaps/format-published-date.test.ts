import { describe, expect, it } from "vitest"

import { createI18n } from "@/i18n"

import { formatPublishedDate } from "./format-published-date"

describe("formatPublishedDate", () => {
  it.each([
    { language: "en" as const, expected: "10 December 2026" },
    { language: "cy" as const, expected: "10 Rhagfyr 2026" },
  ])(
    "formats a valid ISO-8601 publication timestamp in $language",
    ({ language, expected }) => {
      const i18n = createI18n({ language })
      expect(formatPublishedDate("2026-12-10T12:00:00Z", i18n.t)).toBe(expected)
    },
  )

  it.each([
    { label: "undefined", value: undefined },
    { label: "empty string", value: "" },
    { label: "unparseable text", value: "not-a-date" },
  ])("returns undefined for $label without Invalid Date", ({ value }) => {
    const i18n = createI18n({ language: "en" })
    expect(formatPublishedDate(value, i18n.t)).toBeUndefined()
  })
})
