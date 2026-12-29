import { describe, expect, it } from "vitest"

import {
  type ChangedItem,
  compareVersions,
} from "@/domain/roadmap/compare-versions"
import type { ContentLanguage } from "@/domain/roadmap/localised-text"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { makeSnapshotDetail } from "@/domain/roadmap/testing/test-snapshot"

import { beforeAndAfterPage, itemOn } from "./before-and-after"
import { markedUpPage } from "./marked-up"

const item = (id: string, overrides: Partial<RoadmapItem> = {}) =>
  createTestRoadmapItem(id, { id, ...overrides })

const compare = (from: readonly RoadmapItem[], to: readonly RoadmapItem[]) =>
  compareVersions(
    {
      snapshot: makeSnapshotDetail("older", { revision: 1, items: from }),
      readAt: 1,
    },
    {
      snapshot: makeSnapshotDetail("newer", { revision: 2, items: to }),
      readAt: 2,
    },
  )

describe("beforeAndAfterPage (STY-280 S2, S3)", () => {
  it("has each place either version has an item in, counted for each, with what left it", () => {
    const comparison = compare(
      [
        item("same"),
        item("gone"),
        item("left"),
        item("alone", { placement: "later" }),
      ],
      [
        item("same"),
        item("new"),
        item("left", { placement: "next" }),
        item("alone", { placement: "next" }),
      ],
    )
    const page = beforeAndAfterPage(comparison, markedUpPage(comparison, "en"))
    expect(
      page.sections.map(({ placement, counts, movedAway }) => [
        placement,
        counts,
        movedAway.map(({ after }) => after.id),
      ]),
    ).toEqual([
      ["now", { older: 3, newer: 2 }, ["left"]],
      ["next", { older: 0, newer: 2 }, []],
      ["later", { older: 1, newer: 0 }, ["alone"]],
    ])
    expect(page.panelIds).toEqual(["product-details", "items-same"])
  })
})

describe("itemOn (STY-280 S2, S3)", () => {
  /** An item's title and fields on each side, as `field language: words`, marked. */
  function sidesOf(
    before: Partial<RoadmapItem>,
    after: Partial<RoadmapItem>,
    language: ContentLanguage = "en",
  ) {
    const { changes } = compare([item("a", before)], [item("a", after)])
    const signs = { same: "", removed: "-", added: "+" }
    const shown = (
      runs: readonly { mark: keyof typeof signs; text: string }[],
    ) => runs.map(({ mark, text }) => signs[mark] + text).join("|")
    return (["older", "newer"] as const).map((side) => {
      const { title, fields } = itemOn(
        changes[0] as ChangedItem,
        side,
        language,
      )
      return [
        shown(title.words),
        ...fields.map((field) => {
          switch (field.field) {
            case "tags":
              return `tags: ${shown(
                (["same", "removed", "added"] as const).flatMap((mark) =>
                  field[mark].map(({ en }) => ({ mark, text: en })),
                ),
              )}`
            case "details":
              return `details ${field.language}: ${shown(field.lines)}`
            case "description":
            case "phase":
              return `${field.field} ${field.language}: ${shown(field.words)}`
            default:
              return field.field
          }
        }),
      ]
    })
  }

  it("marks each side's own words, leaves out a field it lacks and shows what is the same", () => {
    const tag = (id: string) => ({ id, en: id, cy: "" })
    expect(
      sidesOf(
        {
          phase: { en: "Live", cy: "" },
          description: { en: "Book online", cy: "" },
          tags: [tag("Letters"), tag("Data")],
        },
        {
          phase: { en: "Live", cy: "" },
          description: { en: "Book by phone", cy: "" },
          tags: [tag("Data"), tag("Safety")],
          details: { en: [{ text: "Evenings", level: 0 }], cy: [] },
        },
      ),
    ).toEqual([
      [
        "a",
        "phase en: Live",
        "description en: Book |-online",
        "tags: Data|-Letters",
      ],
      [
        "a",
        "phase en: Live",
        "description en: Book |+by phone",
        "tags: Data|+Safety",
        "details en: +Evenings",
      ],
    ])
  })

  it("breaks the older side's line where only it has the break", () => {
    const [older, newer] = sidesOf(
      { description: { en: "Book\nCancel", cy: "" } },
      { description: { en: "Book Cancel", cy: "" } },
    )
    expect(older).toContain("description en: Book|-\n|\n|Cancel")
    expect(newer).toContain("description en: Book|+ |Cancel")
  })

  it("heads each side as its Welsh reader sees it, and shows English that Welsh came or went beside", () => {
    const english = {
      title: { en: "Records", cy: "" },
      description: { en: "See yours", cy: "" },
    }
    const both = {
      title: { en: "Records", cy: "Cofnodion" },
      description: { en: "See yours", cy: "Gweld" },
    }
    const inEnglish = ["Records", "description en: See yours"]
    expect(sidesOf(english, both, "cy")).toEqual([
      inEnglish,
      ["+Cofnodion", "description en: See yours", "description cy: +Gweld"],
    ])
    expect(sidesOf(both, english, "cy")).toEqual([
      ["-Cofnodion", "description en: See yours", "description cy: -Gweld"],
      inEnglish,
    ])
  })
})
