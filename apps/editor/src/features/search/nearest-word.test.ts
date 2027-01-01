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

  it("gives the nearest word, its language and the search with it put right", () => {
    expect(nearest("prescribng")).toEqual({
      word: "prescribing",
      language: "en",
      search: "prescribing",
    })
    expect(nearest("“Presgripsiynua”")).toEqual({
      word: "presgripsiynau",
      language: "cy",
      search: "“presgripsiynau”",
    })
    expect(nearest("chodd")?.word).toBe("chôd")
  })

  it("passes over words that are found or left out", () => {
    expect(nearest("gp -prescribng plan, prescribng?")?.search).toBe(
      "gp -prescribng plan, prescribing?",
    )
    expect(nearest("prescribing plan")).toBeNull()
  })

  it("gives the word on screen among equals", () => {
    expect(nearest("plax", "en")?.word).toBe("plan")
    expect(nearest("plax", "cy")?.word).toBe("plam")
  })

  it("passes over an English plural whose word is in both languages", () => {
    const texts = [
      itemEntry({
        item: {
          ...createTestRoadmapItem("Booking system"),
          title: { en: "Booking system", cy: "System archebu" },
        },
      }),
    ]
    const query = parseSearch("systems bookng")
    expect(nearestWord(texts, query, "cy")?.search).toBe("systems booking")
  })

  it("gives the whole word for part of one in a phrase, which finds whole words", () => {
    expect(nearest('"prescribin plan')?.search).toBe('"prescribing plan')
    expect(nearest('"prescribin"')?.word).toBe("prescribing")
  })

  it("gives the whole word for part of one before punctuation inside a word", () => {
    const texts = ["Follow-up", "Patient’s record"].map((title) =>
      itemEntry({ item: createTestRoadmapItem(title) }),
    )
    const search = (typed: string) =>
      nearestWord(texts, parseSearch(typed), "en")?.search
    expect(search("follo-up")).toBe("follow-up")
    expect(search("patien's record")).toBe("patient's record")
  })

  it("takes the last word of an open phrase as unfinished, whatever follows it", () => {
    expect(nearest('"by prescribin')).toBeNull()
    expect(nearest('"by prescribin. ')).toBeNull()
  })

  it("never gives back a word the search can't find, such as one after a number", () => {
    const texts = ["10min calls", "Men’s health"].map((title) =>
      itemEntry({ item: createTestRoadmapItem(title) }),
    )
    expect(nearestWord(texts, parseSearch("min"), "en")?.word).toBe("men")
  })

  it("counts two letters swapped as one, so a word a letter away is no nearer", () => {
    const texts = ["Plan", "Pan"].map((title) =>
      itemEntry({ item: createTestRoadmapItem(title) }),
    )
    expect(nearestWord(texts, parseSearch("paln"), "en")?.word).toBe("plan")
  })

  it("gives a word two letters away, but not for a word of three letters", () => {
    expect(nearest("plxa")?.word).toBe("plan")
    expect(nearest("pln")?.word).toBe("plan")
    expect(nearest("pxx")).toBeNull()
  })

  it("gives none for a word further from any", () => {
    expect(nearest("prescrixxxg")).toBeNull()
    expect(nearest("")).toBeNull()
  })
})
