import { describe, expect, it } from "vitest"

import { compareVersions } from "@/domain/roadmap/compare-versions"
import type { ComparedField } from "@/domain/roadmap/compared-fields"
import type { ContentLanguage } from "@/domain/roadmap/localised-text"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type { RoadmapSnapshotContent } from "@/domain/roadmap/roadmap-snapshot"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { makeSnapshotDetail } from "@/domain/roadmap/testing/test-snapshot"

import { markedUpPage } from "./marked-up"

function item(id: string, overrides: Partial<RoadmapItem> = {}): RoadmapItem {
  return createTestRoadmapItem(id, { id, ...overrides })
}

/** The page for a change `from` some items `to` others. */
function pageOf(
  from: readonly RoadmapItem[],
  to: readonly RoadmapItem[],
  {
    language = "en",
    details = {},
  }: {
    language?: ContentLanguage
    details?: Partial<RoadmapSnapshotContent>
  } = {},
) {
  const older = makeSnapshotDetail("older", { revision: 1, items: from })
  const newer = makeSnapshotDetail("newer", { revision: 2, items: to })
  return markedUpPage(
    compareVersions(
      { snapshot: older, readAt: 1 },
      {
        snapshot: { ...newer, roadmap: { ...newer.roadmap, ...details } },
        readAt: 2,
      },
    ),
    language,
  )
}

const nameOf = (field: ComparedField) =>
  "language" in field ? `${field.field} ${field.language}` : field.field

const wordsOf = ({ words }: { words: readonly { text: string }[] }) =>
  words.map(({ text }) => text).join("|")

/** Every part of a page in order: a card's fields, or a panel's items. */
function partsOf(page: ReturnType<typeof markedUpPage>) {
  return page.sections.flatMap(({ parts }) =>
    parts.map((part) =>
      part.kind === "card"
        ? {
            title: wordsOf(part.title),
            fields: part.fields.map(nameOf),
            same: part.same?.fields.map(nameOf) ?? [],
          }
        : part.items.map(({ title }) => wordsOf(title)),
    ),
  )
}

describe("markedUpPage (STY-278 S3 to S5)", () => {
  it("folds neighbouring items that are the same into one panel, apart from the next run", () => {
    const page = pageOf(
      [item("a"), item("b"), item("gone"), item("c"), item("d")],
      [item("a"), item("b"), item("c"), item("d")],
    )
    expect(partsOf(page)).toEqual([
      ["a", "b"],
      { title: "gone", fields: [], same: [] },
      ["c", "d"],
    ])
    expect(page.panelIds).toEqual(["product-details", "items-a", "items-c"])
  })

  it("keeps the heading of each horizon with an item, counting those in the newer version", () => {
    const page = pageOf(
      [item("a"), item("gone"), item("b", { placement: "later" })],
      [item("a"), item("b", { placement: "later" })],
    )
    expect(
      page.sections.map(({ placement, count }) => [placement, count]),
    ).toEqual([
      ["now", 1],
      ["later", 1],
    ])
  })

  it("shows a card's changed fields and folds away the rest, each text once", () => {
    const before = item("a", {
      description: { en: "Book online", cy: "Archebu ar-lein" },
      phase: { en: "Live", cy: "Byw" },
    })
    const after = {
      ...before,
      description: { en: "Book by phone", cy: "Archebu ar-lein" },
    }
    expect(partsOf(pageOf([before], [after]))).toEqual([
      { title: "a", fields: ["description en"], same: ["phase en"] },
    ])
    // A Welsh reader's own description hasn't changed, so it is one of those the same.
    expect(partsOf(pageOf([before], [after], { language: "cy" }))).toEqual([
      {
        title: "a",
        fields: ["description en"],
        same: ["phase cy", "description cy"],
      },
    ])
  })

  it("folds away English for a Welsh reader only where there is no Welsh", () => {
    const before = item("a", { phase: { en: "Live", cy: "" } })
    const page = pageOf([before], [{ ...before, placement: "next" }], {
      language: "cy",
    })
    expect(partsOf(page)).toEqual([
      { title: "a", fields: [], same: ["phase en"] },
    ])
  })

  it("heads a card with the title its reader sees, so Welsh that was removed is a field", () => {
    const page = pageOf(
      [item("a", { title: { en: "Records", cy: "Cofnodion" } })],
      [item("a", { title: { en: "Records", cy: "" } })],
      { language: "cy" },
    )
    expect(partsOf(page)).toEqual([
      { title: "Records", fields: ["title cy"], same: [] },
    ])
  })

  it("still folds away the English a Welsh reader is left with once its Welsh is removed", () => {
    const description = { en: "Book online", cy: "Archebu ar-lein" }
    const page = pageOf(
      [item("a", { description })],
      [item("a", { description: { ...description, cy: "" } })],
      { language: "cy" },
    )
    expect(partsOf(page)).toEqual([
      { title: "a", fields: ["description cy"], same: ["description en"] },
    ])
  })

  it("puts product details in a card where any differ and otherwise in a panel alone", () => {
    const same = pageOf([], [item("a")]).productDetails
    expect(same.fields).toEqual([])
    expect(same.same?.fields.map(nameOf)).toContain("title en")

    const edited = pageOf([], [], { details: { productLead: "Rhys" } })
    expect(edited.productDetails.fields.map(nameOf)).toEqual(["productLead"])
    expect(edited.productDetails.same?.fields.map(nameOf)).not.toContain(
      "productLead",
    )
  })
})
