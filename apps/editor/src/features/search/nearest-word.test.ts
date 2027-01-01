import { describe, expect, it } from "vitest"

import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"

import { nearestWord } from "./nearest-word"
import { itemEntry } from "./search-entry"
import { parseSearch } from "./search-query"

describe("nearestWord (S6)", () => {
  const item = createTestRoadmapItem("Prescribing by GP")
  const entries = [
    itemEntry({
      item: {
        ...item,
        description: { en: "Plan", cy: "Presgripsiynau a Chôd plam" },
      },
    }),
  ]
  const nearest = (typed: string, language: "en" | "cy" = "en") =>
    nearestWord(entries, parseSearch(typed), language)

  it("gives the nearest word, its language and the typed word it stands in for", () => {
    expect(nearest("prescribng")).toEqual({
      typed: "prescribng",
      word: "prescribing",
      language: "en",
    })
    expect(nearest('"Presgripsiynua')).toEqual({
      typed: "Presgripsiynua",
      word: "presgripsiynau",
      language: "cy",
    })
    expect(nearest("chodd")?.word).toBe("chôd")
  })

  it("passes over words that are found or left out", () => {
    expect(nearest("gp -plaan prescribng")?.typed).toBe("prescribng")
    expect(nearest("prescribing plan")).toBeNull()
  })

  it("gives the language on screen among equals", () => {
    expect(nearest("plax", "en")?.word).toBe("plan")
    expect(nearest("plax", "cy")?.word).toBe("plam")
  })

  it("gives none for a word too far from any, or a short one two letters away", () => {
    expect(nearest("cardiology")).toBeNull()
    expect(nearest("plxx")).toBeNull()
    expect(nearest("")).toBeNull()
  })
})
