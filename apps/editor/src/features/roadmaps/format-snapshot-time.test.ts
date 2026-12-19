import { describe, expect, it } from "vitest"

import { createI18n } from "@/i18n"

import { formatSnapshotTime } from "./format-snapshot-time"

describe("formatSnapshotTime (STY-188 D2, D12)", () => {
  it("formats local timestamps at minute, second and millisecond precision in English and Welsh", () => {
    const en = createI18n({ language: "en" }).t
    const cy = createI18n({ language: "cy" }).t
    const iso = new Date(2026, 10, 18, 14, 20, 7, 45).toISOString()

    expect(formatSnapshotTime(iso, en)).toBe("18 November 2026, 14:20")
    expect(formatSnapshotTime(iso, en, "second")).toBe(
      "18 November 2026, 14:20:07",
    )
    expect(formatSnapshotTime(iso, en, "millisecond")).toBe(
      "18 November 2026, 14:20:07.045",
    )
    expect(formatSnapshotTime(iso, cy, "second")).toBe(
      "18 Tachwedd 2026, 14:20:07",
    )
    expect(formatSnapshotTime("not-a-timestamp", en, "second")).toBeUndefined()
    expect(formatSnapshotTime(undefined, en)).toBeUndefined()
  })
})
