import { describe, expect, it } from "vitest"

import { makeSnapshotDetail } from "@/domain/roadmap/testing/test-snapshot"
import { createI18n } from "@/i18n"

import { comparedVersions } from "./compared-versions"

const { t } = createI18n()

/** A version saved at `seconds` past 16:20. */
function read(id: string, seconds: number) {
  return {
    snapshot: makeSnapshotDetail(id, {
      createdAt: new Date(2027, 2, 18, 16, 20, seconds).toISOString(),
    }),
    query: { dataUpdatedAt: 1 },
  }
}

const NO_ROADMAP = { data: null, dataUpdatedAt: 0 }

describe("comparedVersions (STY-278 S2)", () => {
  it("tells apart two versions saved in one minute, and gives a version compared with itself no closer a time", () => {
    const one = read("one", 15)
    const other = read("other", 42)
    const times = (versions: Parameters<typeof comparedVersions>[0]) =>
      comparedVersions(versions, NO_ROADMAP, t).map(
        ({ savedTime }) => savedTime,
      )
    expect(times([one, other])).toEqual([
      "18 March 2027, 16:20:15",
      "18 March 2027, 16:20:42",
    ])
    expect(times([one, one])).toEqual([
      "18 March 2027, 16:20",
      "18 March 2027, 16:20",
    ])
  })
})
