import { describe, expect, it } from "vitest"

import type { Member } from "@/domain/members/member"
import type { ContentLanguage } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"

import { search } from "./search"
import { itemEntry, personEntry, roadmapEntry } from "./search-entry"
import { parseSearch } from "./search-query"

const english = (en: string) => ({ en, cy: "" })
const tag = (en: string, cy = "") => ({ id: en, en, cy })

const item = (title: string, overrides: Partial<RoadmapItem> = {}) =>
  itemEntry({ item: { ...createTestRoadmapItem(title), ...overrides } })

const roadmap = (title: string, overrides: Partial<Roadmap> = {}) =>
  roadmapEntry({
    ...createTestRoadmap("a-roadmap", title, overrides),
    shortName: "WPAS",
  })

/** The titles of the items a search finds, in order. */
const found = (
  items: readonly ReturnType<typeof item>[],
  typed: string,
  language: ContentLanguage = "en",
) =>
  search(items, parseSearch(typed), language).map(
    ({ subject }) => subject.item.title.en,
  )

/** Where a search matched, each part to mark in brackets. */
const why = (
  entry: Parameters<typeof search>[0][number],
  typed: string,
  language: ContentLanguage = "en",
) =>
  search([entry], parseSearch(typed), language)[0]?.matches.map(
    ({ field, language: lang, text, parts }) => {
      const marked = parts.reduceRight(
        (rest, { start, end }) =>
          `${rest.slice(0, start)}[${rest.slice(start, end)}]${rest.slice(end)}`,
        text,
      )
      return [field, lang, marked]
    },
  )

describe("what is searched (S1)", () => {
  it("finds a roadmap by each of its own fields", () => {
    const entry = roadmap("Patient administration", {
      family: { en: "Hospital systems", cy: "Systemau ysbyty" },
      vision: english("One record"),
      serviceDescription: english("Books beds"),
      productLead: "Alex Jones",
    })
    expect(why(entry, "administration")?.[0]?.[0]).toBe("title")
    expect(why(entry, "wpas")).toEqual([["shortName", null, "[WPAS]"]])
    expect(why(entry, "ysbyty")).toEqual([
      ["family", "cy", "Systemau [ysbyty]"],
    ])
    expect(why(entry, "record")?.[0]?.[0]).toBe("vision")
    expect(why(entry, "beds")?.[0]?.[0]).toBe("serviceDescription")
    expect(why(entry, "jones")).toEqual([["productLead", null, "Alex [Jones]"]])
  })

  it("finds an item by each of its own fields, and by nothing it is filed under", () => {
    const entry = item("Letters", {
      description: english("Sent by post"),
      expectedOutcome: english("Fewer calls"),
      details: {
        en: [
          { text: "Templates", level: 0 },
          { text: "Large print", level: 1 },
        ],
        cy: [{ text: "Templedi", level: 0 }],
      },
      phase: english("Beta"),
      tags: [tag("Patient safety", "Diogelwch cleifion")],
      placement: "later",
      writtenHorizon: "Someday",
      unknownOrganisations: ["Powys"],
      organisationIds: ["cardiff"],
    })
    expect(why(entry, "post")?.[0]?.[0]).toBe("description")
    expect(why(entry, "calls")?.[0]?.[0]).toBe("expectedOutcome")
    expect(why(entry, "print")).toEqual([["details", "en", "Large [print]"]])
    expect(why(entry, "templedi")).toEqual([["details", "cy", "[Templedi]"]])
    expect(why(entry, "beta")?.[0]?.[0]).toBe("phase")
    expect(why(entry, "cleifion")).toEqual([
      ["tags", "cy", "Diogelwch [cleifion]"],
    ])
    for (const word of ["later", "someday", "powys", "cardiff"]) {
      expect(why(entry, word)).toBeUndefined()
    }
  })

  it("finds a person by name and never by email address", () => {
    const member: Member = {
      personId: "1",
      displayName: "Siân Evans",
      role: { id: "1", name: "Viewer", systemKey: null },
      management: {
        emails: ["sian@example.org"],
        lastSignInAt: null,
        disabled: false,
      },
    }
    expect(why(personEntry(member), "sian")).toEqual([
      ["name", null, "[Siân] Evans"],
    ])
    expect(why(personEntry(member), "example")).toBeUndefined()
  })
})

describe("every word must match (S2)", () => {
  it("finds the words in any fields and either language, without case or accents", () => {
    const items = [
      item("Appointment letters", {
        description: { en: "By post", cy: "Llythyrau dros y ffôn" },
      }),
      item("Appointment texts"),
    ]
    expect(found(items, "FFON letters")).toEqual(["Appointment letters"])
    expect(found(items, "ffon texts")).toEqual([])
  })

  it.each([
    ["letters", "A letter"],
    ["letter", "Two letters"],
    ["GPs", "For each GP"],
    ["policies", "A policy"],
    ["policy", "Two policies"],
    ["processes", "A process"],
    ["aliases", "An alias"],
    ["patient's", "One patient"],
  ])("finds the singular or plural: %s in %s", (typed, title) => {
    expect(found([item(title)], typed)).toEqual([title])
  })

  it.each([
    ["art", "Bed chart"],
    ["news", "New portal"],
    ["teams", "Teamwork"],
    ["SMS", "Small changes"],
  ])(
    "doesn't find what is only part of another word: %s in %s",
    (typed, title) => {
      expect(found([item(title)], typed)).toEqual([])
    },
  )

  it("takes no English plural for a Welsh word: PAS in pa", () => {
    const items = [
      item("Access log", {
        description: { en: "Records", cy: "Gweld pa sefydliadau" },
      }),
    ]
    expect(found(items, "PAS")).toEqual([])
    expect(found(items, "access -PAS")).toEqual(["Access log"])
  })

  it("takes no English plural for a name: Evans in Evan", () => {
    const evan = personEntry({ displayName: "Evan Jones" })
    expect(why(evan, "evans")).toBeUndefined()
    expect(why(evan, "evan")).toBeDefined()
  })

  it("finds a longer word inside another, and ignores punctuation round it", () => {
    const items = [item("Healthcare records")]
    expect(found(items, "(care), & + record?")).toEqual(["Healthcare records"])
  })
})

describe("phrases and words to leave out (S3)", () => {
  const items = [item("Care plan viewer"), item("Plan care"), item("Planning")]

  it("finds only the phrase, as whole words", () => {
    expect(found(items, '"care plan"')).toEqual(["Care plan viewer"])
    expect(found(items, "“Care  Plan”")).toEqual(["Care plan viewer"])
    expect(found(items, '"care plan."')).toEqual(["Care plan viewer"])
    expect(found(items, '("care plan")')).toEqual(["Care plan viewer"])
    expect(found(items, '"plan"')).toEqual(["Plan care", "Care plan viewer"])
    // Its quote not closed, its last word may still be being typed.
    expect(found(items, '"care pl')).toEqual(["Care plan viewer"])
  })

  it("leaves out what holds a word or phrase, with other words or alone", () => {
    expect(found(items, "plan -viewer")).toEqual(["Plan care", "Planning"])
    expect(found(items, '-"plan care"')).toEqual([
      "Care plan viewer",
      "Planning",
    ])
  })

  it("leaves out what follows a hyphen in brackets", () => {
    expect(found(items, "plan (-viewer)")).toEqual(["Plan care", "Planning"])
    expect(found(items, '(-"care plan")')).toEqual(["Plan care", "Planning"])
  })

  it("leaves out what is found in any field, tags included", () => {
    const tagged = item("Letters", { tags: [tag("Patient safety")] })
    expect(found([tagged, item("Letters")], "letters -safety")).toHaveLength(1)
  })

  it("leaves a hyphen inside a word alone", () => {
    expect(found([item("Follow-up")], "follow-up")).toEqual(["Follow-up"])
  })

  it.each(["", "  ", "-", '"', '""', '-"', "--", "&"])(
    "finds nothing, without an error, for %j",
    (typed) => {
      expect(found(items, typed)).toEqual([])
    },
  )

  it("ignores a lone hyphen beside a word", () => {
    expect(found(items, "viewer -")).toEqual(["Care plan viewer"])
  })
})

describe("what is left out, to keep once the rest is replaced (STY-322 S3)", () => {
  it.each([
    ['cyber -"care plan" -text', '-"care plan" -text'],
    ['cyber -"care pl', '-"care pl'],
    ["cyber", ""],
  ])("is as typed in %j", (typed, without) => {
    expect(parseSearch(typed).typedWithout).toBe(without)
  })
})

describe("best first (S4)", () => {
  it("puts a whole title, a title's start, a title, other text, then tags", () => {
    const items = [
      item("Tagged", { tags: [tag("Patient letters")] }),
      item("Described", { description: english("Patient letters") }),
      item("New patient letters"),
      item("Patient letters by post"),
      item("Patient letters"),
    ]
    expect(found(items, "patient letters")).toEqual([
      "Patient letters",
      "Patient letters by post",
      "New patient letters",
      "Described",
      "Tagged",
    ])
  })

  it("reads a title as it reads the search, without the punctuation round a word", () => {
    const items = [item("New letters (beta)"), item("Letters (beta)")]
    for (const typed of ["letters beta", "Letters (beta)", "letters, beta -"]) {
      expect(found(items, typed)).toEqual([
        "Letters (beta)",
        "New letters (beta)",
      ])
    }
  })

  it("counts a title as starting with a phrase only where its words are whole", () => {
    const items = [item("Planning a care plan"), item("Plan a visit")]
    expect(found(items, '"plan"')[0]).toBe("Plan a visit")
  })

  it("puts a person's whole name first", () => {
    const people = ["Ann Jones", "Ann"].map((displayName) =>
      personEntry({ displayName }),
    )
    const names = search(people, parseSearch("ann"), "en")
    expect(names.map(({ subject }) => subject.displayName)).toEqual([
      "Ann",
      "Ann Jones",
    ])
  })

  it("ranks by the weakest word, so one that needs its tag comes last", () => {
    const items = [
      item("Letters", { tags: [tag("Patient safety")] }),
      item("Posted", { description: english("Patient letters") }),
    ]
    expect(found(items, "patient letters")).toEqual(["Posted", "Letters"])
  })

  it("puts the language on screen first among equals, then the order given", () => {
    const items = [
      item("One", { title: { en: "One data", cy: "Un" } }),
      item("Two", { title: { en: "Two", cy: "Dau data" } }),
      // With no Welsh, its English is what a Welsh interface shows.
      item("Three data"),
    ]
    expect(found(items, "data", "cy")).toEqual([
      "Two",
      "Three data",
      "One data",
    ])
    expect(found(items, "data", "en")).toEqual([
      "One data",
      "Three data",
      "Two",
    ])
  })
})

describe("why it was found (S5)", () => {
  it("gives the best field, its language and every part that matched", () => {
    const entry = item("Letters", {
      title: { en: "Letters", cy: "Llythyrau" },
      description: english("A letter, then more letters and letters"),
    })
    expect(why(entry, "letters")).toEqual([["title", "en", "[Letters]"]])
    expect(why(entry, "llythyr", "en")).toEqual([
      ["title", "cy", "[Llythyr]au"],
    ])
    expect(why(entry, "letters more")).toEqual([
      ["title", "en", "[Letters]"],
      ["description", "en", "A [letter], then [more] [letters] and [letters]"],
    ])
  })

  it("gives the one text that holds the most words, over several as good", () => {
    const entry = item("Title", {
      description: english("By post"),
      expectedOutcome: english("Letters by post"),
    })
    expect(why(entry, "post letters")).toEqual([
      ["expectedOutcome", "en", "[Letters] by [post]"],
    ])
  })

  it("gives the title on screen where it holds as much as one that ranks higher", () => {
    const entry = item("Hospital data", {
      title: { en: "Hospital data", cy: "Data ysbyty" },
    })
    expect(why(entry, "data")).toEqual([["title", "en", "Hospital [data]"]])
  })

  it("marks the text as written, past accents, spaces and words that overlap", () => {
    expect(why(item("Ref 00000"), "0000")?.[0]?.[2]).toBe("Ref [00000]")
    const entry = item("🩺 Ffo\u0302n  iechyd’r plant")
    expect(why(entry, '"ffon iechyd\'r" iechyd')).toEqual([
      ["title", "en", "🩺 [Ffo\u0302n  iechyd’r] plant"],
    ])
  })
})
