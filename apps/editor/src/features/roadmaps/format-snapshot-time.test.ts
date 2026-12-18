import { describe, expect, it } from "vitest"

import { createI18n } from "@/i18n"

import {
  formatSnapshotTime,
  timestampsWithMinuteTies,
} from "./format-snapshot-time"

describe("formatSnapshotTime and timestampsWithMinuteTies", () => {
  it("formats a local save time in English and Welsh using catalogue month names", () => {
    const en = createI18n({ language: "en" })
    const cy = createI18n({ language: "cy" })
    const iso = new Date(2026, 10, 18, 14, 20, 9).toISOString()

    expect(formatSnapshotTime(iso, en.t)).toBe("18 November 2026, 14:20")
    expect(formatSnapshotTime(iso, cy.t)).toBe("18 Tachwedd 2026, 14:20")
    expect(formatSnapshotTime(iso, en.t, { includeSeconds: true })).toBe(
      "18 November 2026, 14:20:09",
    )
    expect(formatSnapshotTime("not-a-date", en.t)).toBeUndefined()
  })

  it("identifies timestamps that share the same local minute for extra precision (STY-188)", () => {
    const t1 = new Date(2026, 10, 18, 14, 20, 5).toISOString()
    const t2 = new Date(2026, 10, 18, 14, 20, 42).toISOString()
    const t3 = new Date(2026, 10, 18, 14, 21, 5).toISOString()

    const ties = timestampsWithMinuteTies([t1, t2, t3])
    expect(ties.has(t1)).toBe(true)
    expect(ties.has(t2)).toBe(true)
    expect(ties.has(t3)).toBe(false)
  })
})
