import { describe, expect, it } from "vitest"

import {
  compareVersions,
  type SavedItem,
  type VersionComparison,
  type VersionRead,
} from "./compare-versions"
import type { Organisation } from "./organisation"
import type { RoadmapItem, RoadmapTag } from "./roadmap-item"
import type { RoadmapPlacement } from "./roadmap-placement"
import type { RoadmapSnapshotContent } from "./roadmap-snapshot"
import { TEST_ORGANISATIONS } from "./testing/test-organisations"
import { createTestRoadmapItem } from "./testing/test-roadmap-item"
import { makeSnapshotDetail } from "./testing/test-snapshot"

function item(
  id: string,
  placement: RoadmapPlacement = "now",
  overrides: Partial<RoadmapItem> = {},
): RoadmapItem {
  return createTestRoadmapItem(id, { id, placement, ...overrides })
}

/** A version read in turn: `readAt` is its revision, so the higher is the later read. */
function version(
  revision: number,
  items: readonly RoadmapItem[],
  {
    organisations = TEST_ORGANISATIONS,
    ...details
  }: Partial<RoadmapSnapshotContent> & {
    organisations?: readonly Organisation[]
  } = {},
): VersionRead {
  const id = `version-${String(revision)}`
  const snapshot = makeSnapshotDetail(id, { revision, items, organisations })
  const roadmap = { ...snapshot.roadmap, ...details }
  return { snapshot: { ...snapshot, roadmap }, readAt: revision }
}

type Entry = VersionComparison["placements"][number]["items"][number]

const idOf = (entry: Entry) =>
  entry.kind === "changed" ? entry.after.id : entry.item.id

/** Each placement that has items, as `kind id` in order. */
function shown({ placements }: VersionComparison) {
  return Object.fromEntries(
    placements
      .filter(({ items }) => items.length > 0)
      .map(({ placement, items }) => [
        placement,
        items.map((entry) => `${entry.kind} ${idOf(entry)}`),
      ]),
  )
}

/** The order changes, each with both orders. */
function orders({ placements }: VersionComparison) {
  const ids = (items: readonly SavedItem[]) => items.map(({ id }) => id).join()
  return placements.flatMap(({ order }) =>
    order
      ? [`${order.placement}: ${ids(order.before)} to ${ids(order.after)}`]
      : [],
  )
}

/** The fields compared for one item changed between two versions of it alone. */
function fieldsOf(before: Partial<RoadmapItem>, after: Partial<RoadmapItem>) {
  const { changes } = compareVersions(
    version(1, [item("a", "now", before)]),
    version(2, [item("a", "now", after)]),
  )
  return changes.flatMap((change) =>
    change.kind === "changed" ? change.fields : [],
  )
}

describe("compareVersions: items (STY-285 S1)", () => {
  const older = version(1, [
    item("first removed", "now"),
    item("stays", "now"),
    item("next removed", "now"),
    item("goes", "now"),
    item("last removed", "now"),
    item("waits", "later"),
  ])
  const newer = version(2, [
    item("new", "now"),
    item("stays", "now"),
    item("newest", "now"),
    item("goes", "next", { title: { en: "Gone", cy: "" } }),
    item("waits", "later"),
  ])

  it("puts each item once where the newer version has it, and a removed one where it was", () => {
    expect(shown(compareVersions(older, newer))).toEqual({
      now: [
        "removed first removed",
        "added new",
        "same stays",
        "removed next removed",
        "removed last removed",
        "added newest",
      ],
      next: ["changed goes"],
      later: ["same waits"],
    })
  })

  it("gives the same result whichever version comes first", () => {
    const comparison = compareVersions(newer, older)
    expect(comparison).toEqual(compareVersions(older, newer))
    expect(comparison.from.revision).toBe(1)
    expect(comparison.to.revision).toBe(2)
  })

  it("makes a moved and renamed item one change with both its placements and titles", () => {
    const [change] = compareVersions(older, newer).placements.flatMap(
      ({ items }) => items.filter(({ kind }) => kind === "changed"),
    )
    expect(change).toMatchObject({
      before: { placement: "now", title: { en: "goes" } },
      after: { placement: "next", title: { en: "Gone" } },
      moved: true,
      edited: true,
    })
  })

  it("says at each placement what moved away, in its old order, as the same changes", () => {
    const { placements } = compareVersions(
      version(1, [item("a"), item("b"), item("stays"), item("gone")]),
      version(2, [item("b", "next"), item("stays"), item("a", "later")]),
    )
    const [, now, next, later] = placements
    expect(now?.movedAway).toEqual([later?.items[0], next?.items[0]])
    expect(now?.movedAway[0]).toBe(later?.items[0])
    expect(next?.movedAway).toEqual([])
  })

  it("gives an added, removed or unchanged item every field it has, none of them changed", () => {
    const described = { description: { en: "Words", cy: "" } }
    const { placements } = compareVersions(
      version(1, [item("gone", "now", described), item("stays", "now")]),
      version(2, [item("stays", "now"), item("new", "now", described)]),
    )
    const fields = placements
      .flatMap(({ items }) => items)
      .map((entry) => [
        entry.kind,
        entry.fields.map(({ field, changed }) => [field, changed]),
      ])
    const title = ["title", false]
    expect(fields).toEqual([
      ["removed", [title, ["description", false]]],
      ["same", [title]],
      ["added", [title, ["description", false]]],
    ])
  })

  it("doesn't call an item that only moved edited", () => {
    const { changes } = compareVersions(
      version(1, [item("a", "now")]),
      version(2, [item("a", "not-doing")]),
    )
    expect(changes).toMatchObject([{ moved: true, edited: false }])
  })

  it("lists the changes in page order, as the same objects the page shows", () => {
    const comparison = compareVersions(
      version(1, [item("a"), item("b"), item("c", "next"), item("d", "later")]),
      version(
        2,
        [item("d", "recently-delivered"), item("b"), item("a"), item("c")],
        { productLead: "Sam Evans" },
      ),
    )
    const now = comparison.placements[1]
    expect(comparison.changes.map(({ kind }) => kind)).toEqual([
      "product-details",
      "changed",
      "order",
      "changed",
    ])
    expect(comparison.changes[0]).toBe(comparison.productDetails)
    expect(comparison.changes[2]).toBe(now?.order)
    expect(comparison.changes[3]).toBe(now?.items[2])
  })

  it("refuses an item no saved version can hold, rather than leave it out", () => {
    const unplaced = version(1, [createTestRoadmapItem("a", { id: null })])
    expect(() => compareVersions(unplaced, version(2, []))).toThrow()
  })
})

describe("compareVersions: order (STY-285 S2)", () => {
  it("finds none where items are added, removed or moved around those that stay", () => {
    const comparison = compareVersions(
      version(1, [item("gone"), item("a"), item("moves"), item("b")]),
      version(2, [
        item("new"),
        item("a"),
        item("b"),
        item("came", "now"),
        item("moves", "next"),
      ]),
    )
    expect(orders(comparison)).toEqual([])
  })

  it("makes one change for each placement whose kept items swap, naming only those", () => {
    const comparison = compareVersions(
      version(1, [
        item("a"),
        item("gone"),
        item("b"),
        item("c"),
        item("d", "next"),
      ]),
      version(2, [item("c"), item("d"), item("a"), item("new"), item("b")]),
    )
    expect(orders(comparison)).toEqual(["now: a,b,c to c,a,b"])
    expect(shown(comparison)).toEqual({
      now: [
        "same c",
        "changed d",
        "same a",
        "removed gone",
        "added new",
        "same b",
      ],
    })
  })
})

describe("compareVersions: an item's fields (STY-285 S3)", () => {
  it.each([
    {
      label: "an edit to English that has no Welsh",
      before: { en: "Old", cy: "" },
      after: { en: "New", cy: "" },
      expected: [{ language: "en", changed: true, hasWelsh: false }],
    },
    {
      label: "an edit to English whose Welsh was removed with it",
      before: { en: "Old", cy: "Hen" },
      after: { en: "New", cy: "" },
      expected: [
        { language: "en", changed: true, hasWelsh: true },
        { language: "cy", changed: true, hasWelsh: true },
      ],
    },
    {
      label:
        "Welsh added in the same words as the English a reader saw instead",
      before: { en: "Beta", cy: "" },
      after: { en: "Beta", cy: "Beta" },
      expected: [
        { language: "en", changed: false, hasWelsh: true },
        { language: "cy", changed: true, hasWelsh: true },
      ],
    },
  ])("tells the languages apart: $label", ({ before, after, expected }) => {
    const fields = fieldsOf({ description: before }, { description: after })
    expect(fields.filter(({ field }) => field === "description")).toMatchObject(
      expected,
    )
  })

  it("compares each language's details as its own outline", () => {
    const fields = fieldsOf(
      { details: { en: [{ text: "Online", level: 0 }], cy: [] } },
      {
        details: {
          en: [{ text: "Online", level: 0 }],
          cy: [{ text: "Ar-lein", level: 0 }],
        },
      },
    )
    expect(fields.filter(({ field }) => field === "details")).toEqual([
      {
        field: "details",
        language: "en",
        hasWelsh: true,
        changed: false,
        lines: [{ mark: "same", text: "Online", level: 0 }],
      },
      {
        field: "details",
        language: "cy",
        hasWelsh: true,
        changed: true,
        lines: [{ mark: "added", text: "Ar-lein", level: 0 }],
      },
    ])
  })

  it("marks whole tags and organisations by ID, and keeps the fields that are the same", () => {
    const tag = (id: string): RoadmapTag => ({ id, en: id, cy: "" })
    const fields = fieldsOf(
      {
        phase: { en: "Alpha", cy: "" },
        tags: [tag("t1"), tag("t2")],
        organisationIds: ["phw", "heiw"],
      },
      {
        phase: { en: "Alpha", cy: "" },
        tags: [tag("t2"), tag("t3")],
        organisationIds: ["heiw", "bcuhb"],
      },
    )
    expect(fields).toMatchObject([
      { field: "title", changed: false },
      { field: "phase", changed: false },
      {
        field: "tags",
        changed: true,
        removed: [{ id: "t1" }],
        added: [{ id: "t3" }],
        same: [{ id: "t2" }],
      },
      {
        field: "organisations",
        changed: true,
        removed: [{ id: "phw" }],
        added: [{ id: "bcuhb" }],
        same: [{ id: "heiw" }],
      },
    ])
  })

  it("finds no change in another order of tags or organisations", () => {
    const tags = ["t1", "t2"].map((id) => ({ id, en: id, cy: "" }))
    const fields = fieldsOf(
      { tags, organisationIds: ["phw", "heiw"] },
      { tags: tags.toReversed(), organisationIds: ["heiw", "phw"] },
    )
    expect(fields).toEqual([])
  })

  it.each([
    { label: "newer", olderReadAt: 1, newerReadAt: 2 },
    { label: "older", olderReadAt: 2, newerReadAt: 1 },
  ])(
    "takes every name from the later read, here the $label version's, with no change for it",
    ({ olderReadAt, newerReadAt }) => {
      const versionRead = (
        revision: number,
        readAt: number,
        removed: string[],
      ) => {
        const name = { en: readAt === 2 ? "Today" : "Before", cy: "" }
        const holding = {
          tags: [{ id: "t1", ...name }],
          organisationIds: ["phw"],
        }
        const { snapshot } = version(
          revision,
          ["a", ...removed].map((id) => item(id, "now", holding)),
          {
            organisations: TEST_ORGANISATIONS.filter(
              ({ id }) => id === "phw",
            ).map((phw) => ({ ...phw, shortName: name })),
            family: name,
            category: name,
          },
        )
        return { snapshot, readAt }
      }
      const comparison = compareVersions(
        versionRead(1, olderReadAt, ["gone"]),
        versionRead(2, newerReadAt, []),
      )
      expect(comparison.changes).toMatchObject([
        { kind: "removed", item: { tags: [{ en: "Today" }] } },
      ])
      expect(comparison.organisations).toMatchObject([
        { shortName: { en: "Today" } },
      ])
      expect(comparison.productDetails.fields).toMatchObject([
        { field: "title" },
        { field: "title" },
        { field: "family", before: { en: "Today" }, after: { en: "Today" } },
        { field: "category", before: { en: "Today" }, after: { en: "Today" } },
        { field: "statusLabel" },
        { field: "statusLabel" },
        { field: "productLead" },
      ])
    },
  )
})

describe("compareVersions: product details (STY-285 S4)", () => {
  it("makes one change of every differing field, leaving out the date and the short name", () => {
    const { changes, lastUpdated } = compareVersions(
      version(1, []),
      version(2, [], {
        title: { en: "NHS Wales App", cy: "Ap y GIG" },
        shortName: "app",
        familyId: "fam-2",
        family: { en: "Screening", cy: "" },
        lastUpdated: "2027-03-18",
        vision: { en: "One app", cy: "" },
      }),
    )
    expect(changes).toMatchObject([
      {
        kind: "product-details",
        edited: true,
        fields: [
          { field: "title", language: "en", changed: false },
          { field: "title", language: "cy", changed: true },
          {
            field: "family",
            changed: true,
            before: { en: "Patient access" },
            after: { en: "Screening" },
          },
          { field: "category", changed: false },
          { field: "statusLabel", language: "en", changed: false },
          { field: "statusLabel", language: "cy", changed: false },
          { field: "productLead", changed: false },
          { field: "vision", language: "en", changed: true, hasWelsh: false },
        ],
      },
    ])
    expect(lastUpdated).toBeNull()
  })

  it.each([
    { was: "2027-03-03", is: "2027-03-03", expected: { kind: "same" } },
    { was: null, is: null, expected: { kind: "same" } },
    {
      was: "2027-03-03",
      is: "2027-03-18",
      expected: { kind: "changed", from: "2027-03-03", to: "2027-03-18" },
    },
    {
      was: null,
      is: "2027-03-18",
      expected: { kind: "added", to: "2027-03-18" },
    },
    {
      was: "2027-03-03",
      is: null,
      expected: { kind: "removed", from: "2027-03-03" },
    },
  ])(
    "says what happened to the date where nothing else differs: $was to $is",
    ({ was, is, expected }) => {
      const { changes, lastUpdated } = compareVersions(
        version(1, [item("a")], { lastUpdated: was }),
        version(2, [item("a")], { lastUpdated: is }),
      )
      expect(changes).toEqual([])
      expect(lastUpdated).toEqual(expected)
    },
  )
})
