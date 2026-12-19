import { describe, expect, it } from "vitest"

import { createI18n } from "@/i18n"

import {
  formatSnapshotTime,
  snapshotTimePrecisions,
} from "./format-snapshot-time"

describe("formatSnapshotTime and snapshotTimePrecisions (STY-188 D2, D12)", () => {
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

  it("keeps minute precision for distinct save times and increases precision only for colliding groups", () => {
    const tMinuteA = new Date(2026, 11, 14, 9, 35, 10, 0).toISOString()
    const tMinuteB = new Date(2026, 11, 14, 9, 35, 42, 0).toISOString()
    const tSecondA = new Date(2026, 11, 10, 11, 5, 18, 120).toISOString()
    const tSecondB = new Date(2026, 11, 10, 11, 5, 18, 840).toISOString()
    const tSecondC = new Date(2026, 11, 10, 11, 5, 55, 0).toISOString()
    const tUnique = new Date(2026, 10, 18, 14, 20, 0, 0).toISOString()

    const precisions = snapshotTimePrecisions([
      { id: "m1", createdAt: tMinuteA },
      { id: "m2", createdAt: tMinuteB },
      { id: "s1", createdAt: tSecondA },
      { id: "s2", createdAt: tSecondB },
      { id: "s3", createdAt: tSecondC },
      { id: "u1", createdAt: tUnique },
      { id: "bad", createdAt: "not-a-date" },
    ])

    expect(precisions.get("m1")).toBe("second")
    expect(precisions.get("m2")).toBe("second")
    expect(precisions.get("s1")).toBe("millisecond")
    expect(precisions.get("s2")).toBe("millisecond")
    expect(precisions.get("s3")).toBe("second")
    expect(precisions.get("u1")).toBe("minute")
    expect(precisions.get("bad")).toBe("minute")
  })
})
