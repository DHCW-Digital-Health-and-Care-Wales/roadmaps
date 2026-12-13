import { afterEach, describe, expect, it, vi } from "vitest"

import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"

import { titleOrder } from "./title-order"

afterEach(() => {
  vi.restoreAllMocks()
})

describe("titleOrder (STY-182)", () => {
  it("orders roadmaps by title as people read each language: accents folded in, numbers by value, Welsh digraphs as letters", () => {
    const roadmaps = [
      createTestRoadmap("r10", "Release 10"),
      createTestRoadmap("llyfr", "Llyfrgell", {
        title: { en: "Library", cy: "Llyfrgell" },
      }),
      createTestRoadmap("eye", "Éye care"),
      createTestRoadmap("r9", "Release 9"),
      createTestRoadmap("lyw", "Lywio", {
        title: { en: "Lywio", cy: "Lywio" },
      }),
    ]
    const titles = (language: "en" | "cy") =>
      [...roadmaps].sort(titleOrder(language)).map(({ id }) => id)

    expect(titles("en")).toEqual(["eye", "llyfr", "lyw", "r9", "r10"])
    // Welsh sorts "ll" after every other "l…", and shows English where Welsh is empty.
    expect(titles("cy")).toEqual(["eye", "lyw", "llyfr", "r9", "r10"])
  })

  it("makes one collator for each language, however often it is asked", async () => {
    vi.resetModules()
    const made = vi.spyOn(Intl, "Collator")
    const fresh = await import("./title-order")
    for (const language of ["en", "cy", "en", "cy", "en"] as const) {
      fresh.textOrder(language)("a", "b")
      fresh.titleOrder(language)
    }
    expect(made.mock.calls.map(([language]) => language)).toEqual(["en", "cy"])
  })
})
