import { describe, expect, it } from "vitest"

import { createI18n } from "@/i18n"

import { formatSnapshotTime } from "./format-snapshot-time"

describe("formatSnapshotTime", () => {
  it("formats a local save time in English and Welsh using catalogue month names", () => {
    const en = createI18n({ language: "en" })
    const cy = createI18n({ language: "cy" })
    const iso = new Date(2026, 10, 18, 14, 20, 9).toISOString()

    expect(formatSnapshotTime(iso, en.t)).toBe("18 November 2026, 14:20")
    expect(formatSnapshotTime(iso, cy.t)).toBe("18 Tachwedd 2026, 14:20")
    expect(formatSnapshotTime("not-a-date", en.t)).toBeUndefined()
  })
})
