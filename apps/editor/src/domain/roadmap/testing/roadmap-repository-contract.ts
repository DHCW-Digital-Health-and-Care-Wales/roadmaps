import { describe, expect, it } from "vitest"

import { isAppError } from "@/lib/errors"

import type { Category } from "../category"
import type { Family } from "../family"
import type { FamilyEdit } from "../family-changes"
import type { Roadmap } from "../roadmap"
import {
  type FieldChange,
  type ItemChanges,
  markedUpdated,
  NO_CHANGES,
  type PublishOutcome,
  type RoadmapChanges,
} from "../roadmap-changes"
import type { RoadmapItem, RoadmapTag } from "../roadmap-item"
import type { RoadmapRepository } from "../roadmap-repository"
import type { ContractDataSource } from "./contract-data-source"
import type { ContractWrite } from "./contract-write"
import { categoriesOf, familiesOf } from "./linked-lists"
import { describeMovedItems } from "./moved-item-contract"
import { describeNewItems } from "./new-item-contract"
import { describeNewRoadmap } from "./new-roadmap-contract"
import { describePlacementOrders } from "./placement-order-contract"
import { describePublishedState } from "./published-state-contract"
import { describeRemovedItems } from "./removed-item-contract"
import { createTestRoadmap, inStep } from "./test-roadmap"
import { createTestRoadmapItem } from "./test-roadmap-item"

/** Each roadmap's items by roadmap id; a roadmap with no entry has none. */
export type RoadmapItemsById = Readonly<Record<string, readonly RoadmapItem[]>>

export interface ContractOptions {
  /** Defaults to writes that succeed. */
  write?: ContractWrite | undefined
  /** Defaults to the families the roadmaps are linked to. */
  families?: readonly Family[] | undefined
  /** Defaults to the categories the roadmaps are linked to. */
  categories?: readonly Category[] | undefined
}

export interface RoadmapRepositoryContractSetup {
  /**
   * Returns a repository whose data source holds exactly these roadmaps and their items,
   * as the data source orders them: roadmaps by id, families and categories by English
   * name, each roadmap's items in page order (by placement, then in each placement's
   * order), its tags by English name and its organisations as every data source orders
   * those the fixtures name. Roadmap ids are
   * URL-safe slugs, which every adapter can store and give back unchanged; every other
   * id is `dataSource`'s for the name a fixture gives it, and every item has one and a
   * placement. Publishing changes what the repository later reads. A roadmap linked to a
   * family or category is in step with it: `familiesOf` and `categoriesOf` give the
   * lists, unless `options` does.
   */
  withRoadmaps(
    roadmaps: readonly Roadmap[],
    items?: RoadmapItemsById,
    options?: ContractOptions,
  ): RoadmapRepository
  /** Returns a repository whose data source fails on every request. */
  failing(): RoadmapRepository
  /** The ids its data source holds the fixtures by. */
  dataSource: ContractDataSource
}

const change = (base: string, value: string): FieldChange => ({ base, value })

function edit(
  item: RoadmapItem,
  position: number,
  fields: ItemChanges["fields"],
): ItemChanges {
  return { item, position, fields }
}

/** Only the roadmap's own text changes. */
function roadmapOnly(roadmap: RoadmapChanges["roadmap"]): RoadmapChanges {
  return { ...NO_CHANGES, roadmap }
}

/**
 * The outcome without `public`, which only a data source that knows it gives: the API
 * says whether the roadmap is published once it is, as every roadmap these tests publish
 * is (STY-148 D1).
 */
export function settled(outcome: PublishOutcome): PublishOutcome {
  if (outcome.status !== "published" || outcome.public === undefined) {
    return outcome
  }
  expect(outcome.public).toBe(true)
  return { status: outcome.status }
}

/** An item's tags' English names, as a set: an order is only a data source's. */
function tagNames({ tags }: RoadmapItem): string[] {
  return tags.map(({ en }) => en).sort()
}

/**
 * The shared contract's fixtures, held by `dataSource`'s ids: three roadmaps, in two
 * families, and Product A's items, every field of one filled in English and Welsh but
 * tags and details, whose Welsh a spreadsheet locks (STY-037 D14, STY-039 D8).
 */
function contractFixtures({ id, tagId }: ContractDataSource) {
  const tag = (en: string): RoadmapTag => ({ id: tagId(en), en, cy: "" })
  const singleRecord: Family = {
    id: id("fc29g5b9"),
    name: { en: "Single Record", cy: "" },
    colour: "#325083",
  }
  const medicines: Family = {
    id: id("vdkxj63m"),
    name: {
      en: "Medicines & Diagnostics",
      cy: "Meddyginiaethau a Diagnosteg",
    },
    colour: "#006747",
  }
  const roadmap = (
    slug: string,
    title: string,
    overrides: Partial<Omit<Roadmap, "id">> = {},
  ) => createTestRoadmap(slug, title, { itemsLocation: id(slug), ...overrides })
  const inFamily = (family: Family) => ({
    family: family.name,
    familyId: family.id,
    colour: family.colour,
  })
  const productA = roadmap("producta", "Product A roadmap", {
    category: {
      en: "GP & Community Services",
      cy: "Meddygon Teulu a Gwasanaethau Cymunedol",
    },
    categoryId: id("khzpchkh"),
    ...inFamily(singleRecord),
    statusLabel: { en: "Beta", cy: "" },
    productLead: "Alex Jones, Sam Evans",
    lastUpdated: "2026-10-01",
    vision: { en: "Where Product A is heading.\nAnd why.", cy: "" },
    serviceDescription: { en: "What Product A does.", cy: "" },
  })
  const productB = roadmap("product-b-2027", "Product B — 2027", {
    title: { en: "Product B — 2027", cy: "Cynnyrch B — 2027" },
    ...inFamily(medicines),
  })
  const template = roadmap("0", "Template", { published: false })
  const everyField: RoadmapItem = {
    ...createTestRoadmapItem("Every field"),
    id: id("k7q2xw"),
    title: { en: "Every field", cy: "Pob maes" },
    placement: "recently-delivered",
    description: { en: "What it is.\nIn two lines.", cy: "Beth ydyw." },
    expectedOutcome: { en: "What changes.", cy: "" },
    phase: { en: "Beta", cy: "Beta" },
    tags: [tag("Service X"), tag("Service Y")],
    organisationIds: [id("cavuhb"), id("sbuhb")],
    details: {
      en: [
        { text: "First", level: 0 },
        { text: "Nested", level: 1 },
        { text: "Deeper", level: 2 },
      ],
      cy: [],
    },
  }
  const laterWork = createTestRoadmapItem("Later work", {
    id: id("lt4wrk"),
    placement: "later",
  })
  const templateWork = createTestRoadmapItem("Template work", {
    id: id("tm9wrk"),
    placement: "not-doing",
  })
  return {
    tag,
    singleRecord,
    medicines,
    /** In the order the data source lists them: by id. */
    roadmaps: [template, productB, productA] as const,
    productA,
    productB,
    template,
    everyField,
    laterWork,
    items: {
      producta: [everyField, laterWork],
      "0": [templateWork],
    } satisfies RoadmapItemsById,
    /** The fixtures with Product A's fields changed, still in step with its lists. */
    withProductA: (overrides: Partial<Roadmap>): Roadmap[] => [
      template,
      productB,
      inStep({ ...productA, ...overrides }),
    ],
  }
}

/**
 * Behaviour every `RoadmapRepository` adapter must share (ADR-002). Call it from the
 * adapter's test file with a setup that seeds that adapter's data source; a spreadsheet's
 * adapters call `describeSpreadsheetRepositoryContract`, which runs it beside the rules
 * only a spreadsheet holds.
 */
export function describeRoadmapRepositoryContract(
  adapterName: string,
  setup: RoadmapRepositoryContractSetup,
): void {
  const fixtures = contractFixtures(setup.dataSource)
  const { roadmaps, items } = fixtures
  const { id } = setup.dataSource

  describe(`${adapterName} satisfies the RoadmapRepository contract`, () => {
    it("lists every roadmap as plain data in data-source order", async () => {
      const listed = await setup.withRoadmaps(roadmaps).listRoadmaps()

      expect(listed).toStrictEqual(roadmaps)
    })

    it("lists nothing when the data source has no roadmaps", async () => {
      await expect(setup.withRoadmaps([]).listRoadmaps()).resolves.toEqual([])
    })

    it("returns a new array on every call", async () => {
      const repository = setup.withRoadmaps(roadmaps)

      const first = await repository.listRoadmaps()
      first.pop()

      expect(await repository.listRoadmaps()).toStrictEqual(roadmaps)
    })

    it("rejects with an AppError when the data source fails", async () => {
      const error: unknown = await setup
        .failing()
        .listRoadmaps()
        .catch((reason: unknown) => reason)

      expect(isAppError(error)).toBe(true)
    })

    it("rejects with the abort reason when the signal is already aborted", async () => {
      const reason = new DOMException("Cancelled by test", "AbortError")

      await expect(
        setup
          .withRoadmaps(roadmaps)
          .listRoadmaps({ signal: AbortSignal.abort(reason) }),
      ).rejects.toBe(reason)
    })

    it("lists the families and categories as plain data in data-source order", async () => {
      const families: Family[] = [
        {
          id: id("vdkxj63m"),
          name: { en: "Medicines", cy: "" },
          colour: "#006747",
        },
        {
          id: id("fc29g5b9"),
          name: { en: "Single Record", cy: "Cofnod Sengl" },
          colour: "#12a3c9",
        },
      ]
      const categories: Category[] = [
        {
          id: id("khzpchkh"),
          name: { en: "GP & Community Services", cy: "Meddygon Teulu" },
        },
      ]
      const repository = setup.withRoadmaps([], {}, { families, categories })

      expect(await repository.listFamilies()).toStrictEqual(families)
      expect(await repository.listCategories()).toStrictEqual(categories)
      expect(await setup.withRoadmaps(roadmaps).listFamilies()).toStrictEqual(
        familiesOf(roadmaps),
      )
    })

    it("returns new lists on every call", async () => {
      const repository = setup.withRoadmaps(roadmaps)

      const families = await repository.listFamilies()
      families?.pop()
      const categories = await repository.listCategories()
      categories?.pop()

      expect(await repository.listFamilies()).toStrictEqual(
        familiesOf(roadmaps),
      )
      expect(await repository.listCategories()).toStrictEqual(
        categoriesOf(roadmaps),
      )
    })

    it("rejects lists with an AppError when the data source fails, or with the abort reason", async () => {
      const failing = setup.failing()
      for (const read of [
        () => failing.listFamilies(),
        () => failing.listCategories(),
      ]) {
        expect(
          isAppError(await read().catch((reason: unknown) => reason)),
        ).toBe(true)
      }
      const reason = new DOMException("Cancelled by test", "AbortError")
      const signal = AbortSignal.abort(reason)
      const repository = setup.withRoadmaps(roadmaps)
      await expect(repository.listFamilies({ signal })).rejects.toBe(reason)
      await expect(repository.listCategories({ signal })).rejects.toBe(reason)
    })

    it("lists the organisations as plain data, each with its id, code, names and whether it is national (S2)", async () => {
      const repository = setup.withRoadmaps(roadmaps, items)

      const organisations = await repository.listOrganisations()

      expect(organisations.length).toBeGreaterThan(0)
      expect(new Set(organisations.map(({ id }) => id)).size).toBe(
        organisations.length,
      )
      for (const organisation of organisations) {
        expect(organisation).toStrictEqual({
          id: expect.stringMatching(/\S/) as unknown,
          code: expect.stringMatching(/\S/) as unknown,
          shortName: expect.stringMatching(/\S/) as unknown,
          name: {
            en: expect.stringMatching(/\S/) as unknown,
            cy: expect.any(String) as unknown,
          },
          national: expect.any(Boolean) as unknown,
        })
      }
      expect(organisations.filter(({ national }) => national)).toHaveLength(1)
      // A new array each call, so a screen can't change the list by sorting it.
      organisations.pop()
      expect(await repository.listOrganisations()).toHaveLength(
        organisations.length + 1,
      )
    })

    it("names, for every item, only organisations the list holds (S3)", async () => {
      const repository = setup.withRoadmaps(roadmaps, items)

      const listed = new Set(
        (await repository.listOrganisations()).map(({ id }) => id),
      )
      const read = await repository.listRoadmapItems("producta")

      expect(read[0]?.organisationIds).toEqual(
        expect.arrayContaining([id("cavuhb"), id("sbuhb")]),
      )
      for (const { organisationIds } of read) {
        for (const each of organisationIds) expect(listed).toContain(each)
      }
    })

    it("rejects the organisation list with the abort reason when the signal is already aborted", async () => {
      const reason = new DOMException("Cancelled by test", "AbortError")

      await expect(
        setup
          .withRoadmaps(roadmaps)
          .listOrganisations({ signal: AbortSignal.abort(reason) }),
      ).rejects.toBe(reason)
    })

    it("lists a roadmap's items as plain data in data-source order", async () => {
      const repository = setup.withRoadmaps(roadmaps, items)

      expect(await repository.listRoadmapItems("producta")).toStrictEqual(
        items.producta,
      )
      expect(await repository.listRoadmapItems("0")).toStrictEqual(items["0"])
    })

    it("lists no items for a roadmap that has none", async () => {
      await expect(
        setup.withRoadmaps(roadmaps, items).listRoadmapItems("product-b-2027"),
      ).resolves.toEqual([])
    })

    it("returns new items on every call", async () => {
      const repository = setup.withRoadmaps(roadmaps, items)

      const first = await repository.listRoadmapItems("producta")
      first.pop()

      expect(await repository.listRoadmapItems("producta")).toStrictEqual(
        items.producta,
      )
    })

    it("rejects with a not-found AppError, not retryable, for an unknown id", async () => {
      await expect(
        setup.withRoadmaps(roadmaps, items).listRoadmapItems("unknown"),
      ).rejects.toMatchObject({ kind: "not-found", retryable: false })
    })

    it("rejects items with an AppError when the data source fails", async () => {
      const error: unknown = await setup
        .failing()
        .listRoadmapItems("producta")
        .catch((reason: unknown) => reason)

      expect(isAppError(error)).toBe(true)
    })

    it("rejects items with the abort reason when the signal is already aborted", async () => {
      const reason = new DOMException("Cancelled by test", "AbortError")

      await expect(
        setup
          .withRoadmaps(roadmaps, items)
          .listRoadmapItems("producta", { signal: AbortSignal.abort(reason) }),
      ).rejects.toBe(reason)
    })

    describePublishing(setup)
    describeFamilyChanges(setup)
    describeListMatch(setup)
    describePublishedState(setup)
    describeMovedItems(setup)
    describeNewItems(setup)
    describePlacementOrders(setup)
    describeRemovedItems(setup)
    describeNewRoadmap(setup)
  })
}

/** ADR-012's publish: what is written, what is refused, and when the write fails. */
function describePublishing(setup: RoadmapRepositoryContractSetup): void {
  const fixtures = contractFixtures(setup.dataSource)
  const { roadmaps, items, everyField, laterWork, tag, withProductA } = fixtures
  const { id } = setup.dataSource

  describe("publishing a roadmap's changes", () => {
    it("writes the changed English only, keeping Welsh and every other field (S1)", async () => {
      const repository = setup.withRoadmaps(roadmaps, items)

      const outcome = await repository.publishRoadmapChanges("producta", {
        ...NO_CHANGES,
        roadmap: { statusLabel: change("Beta", "Live") },
        items: [
          edit(everyField, 0, {
            title: change("Every field", "Every field, renamed"),
            phase: change("Beta", "Live"),
          }),
          edit(laterWork, 1, { description: change("", "Now described") }),
        ],
      })

      expect(settled(outcome)).toEqual({ status: "published" })
      expect(await repository.listRoadmaps()).toStrictEqual(
        withProductA({ statusLabel: { en: "Live", cy: "" } }),
      )
      expect(await repository.listRoadmapItems("producta")).toStrictEqual([
        {
          ...everyField,
          title: { en: "Every field, renamed", cy: "Pob maes" },
          phase: { en: "Live", cy: "Beta" },
        },
        { ...laterWork, description: { en: "Now described", cy: "" } },
      ])
      expect(await repository.listRoadmapItems("0")).toStrictEqual(items["0"])
    })

    it("writes values exactly as typed, trimmed, and clears a field set to blank (S3)", async () => {
      const repository = setup.withRoadmaps(roadmaps, items)

      await repository.publishRoadmapChanges("producta", {
        ...NO_CHANGES,
        roadmap: {
          vision: change(
            "Where Product A is heading.\nAnd why.",
            "  Trimmed \n",
          ),
          productLead: change("Alex Jones, Sam Evans", ""),
        },
        items: [
          edit(everyField, 0, {
            description: change("What it is.\nIn two lines.", ""),
          }),
          edit(laterWork, 1, {
            title: change("Later work", "=SUM(A1)"),
            description: change("", "42"),
            expectedOutcome: change("", "1/2"),
            phase: change("", "TRUE"),
          }),
        ],
      })

      expect(await repository.listRoadmaps()).toStrictEqual(
        withProductA({ vision: { en: "Trimmed", cy: "" }, productLead: null }),
      )
      const [first, second] = await repository.listRoadmapItems("producta")
      expect(first).toStrictEqual({ ...everyField, description: null })
      expect(second).toMatchObject({
        title: { en: "=SUM(A1)" },
        description: { en: "42" },
        expectedOutcome: { en: "1/2" },
        phase: { en: "TRUE" },
      })
    })

    it("finds an item by its ID once a co-lead's item is before it (S4)", async () => {
      const inserted = createTestRoadmapItem("Inserted by a co-lead", {
        id: id("in5rtd"),
        placement: "recently-delivered",
      })
      const repository = setup.withRoadmaps(roadmaps, {
        producta: [inserted, everyField],
      })

      const outcome = await repository.publishRoadmapChanges("producta", {
        ...NO_CHANGES,
        items: [edit(everyField, 0, { phase: change("Beta", "Live") })],
      })

      expect(settled(outcome)).toEqual({ status: "published" })
      expect(await repository.listRoadmapItems("producta")).toStrictEqual([
        inserted,
        { ...everyField, phase: { en: "Live", cy: "Beta" } },
      ])
    })

    it("treats an item already holding the pending values as published (S5, S12)", async () => {
      const written = { ...laterWork, phase: { en: "Alpha", cy: "" } }
      const repository = setup.withRoadmaps(roadmaps, {
        producta: [everyField, written],
      })

      const outcome = await repository.publishRoadmapChanges("producta", {
        ...NO_CHANGES,
        items: [edit(laterWork, 1, { phase: change("", "Alpha") })],
      })

      expect(settled(outcome)).toEqual({ status: "published" })
      expect(await repository.listRoadmapItems("producta")).toStrictEqual([
        everyField,
        written,
      ])
    })

    it("treats a repeated publish that clears translated English as published (S5, S12)", async () => {
      const translated = {
        ...laterWork,
        description: { en: "Before", cy: "Cyn" },
      }
      const repository = setup.withRoadmaps(roadmaps, {
        producta: [everyField, translated],
      })
      const clear = {
        ...NO_CHANGES,
        items: [edit(translated, 1, { description: change("Before", "") })],
      }
      await repository.publishRoadmapChanges("producta", clear)
      const [, cleared] = await repository.listRoadmapItems("producta")

      const outcome = await repository.publishRoadmapChanges("producta", clear)

      expect(settled(outcome)).toEqual({ status: "published" })
      expect(cleared).toMatchObject({
        title: laterWork.title,
        description: null,
      })
    })

    it("refuses a field a co-lead changed, writing nothing (S8)", async () => {
      const coLeadItem = {
        ...everyField,
        expectedOutcome: { en: "Theirs", cy: "" },
      }
      const coLeadRoadmaps = withProductA({
        statusLabel: { en: "Live", cy: "" },
      })
      const repository = setup.withRoadmaps(coLeadRoadmaps, {
        producta: [coLeadItem, laterWork],
      })
      const itemEdit = edit(everyField, 0, {
        title: change("Every field", "Every field, renamed"),
        expectedOutcome: change("What changes.", "Mine"),
      })

      const outcome = await repository.publishRoadmapChanges("producta", {
        ...NO_CHANGES,
        roadmap: {
          statusLabel: change("Beta", "Alpha"),
          vision: change("Where Product A is heading.\nAnd why.", "New vision"),
        },
        items: [itemEdit],
      })

      expect(outcome).toEqual({
        status: "refused",
        conflicts: [
          {
            subject: "roadmap",
            field: "statusLabel",
            base: "Beta",
            pending: "Alpha",
            current: "Live",
          },
          {
            subject: "item",
            item: itemEdit,
            field: "expectedOutcome",
            base: "What changes.",
            pending: "Mine",
            current: "Theirs",
          },
        ],
        missingItems: [],
      })
      expect(await repository.listRoadmaps()).toStrictEqual(coLeadRoadmaps)
      expect(await repository.listRoadmapItems("producta")).toStrictEqual([
        coLeadItem,
        laterWork,
      ])
    })

    it("publishes a field a co-lead set to the same value, and keeps fields not edited (S8)", async () => {
      const coLeadItem = {
        ...everyField,
        title: { en: "Every field, renamed", cy: "Pob maes" },
        expectedOutcome: { en: "Theirs", cy: "" },
      }
      const repository = setup.withRoadmaps(roadmaps, {
        producta: [coLeadItem, laterWork],
      })

      const outcome = await repository.publishRoadmapChanges("producta", {
        ...NO_CHANGES,
        items: [
          edit(everyField, 0, {
            title: change("Every field", "Every field, renamed"),
            phase: change("Beta", "Live"),
          }),
        ],
      })

      expect(settled(outcome)).toEqual({ status: "published" })
      expect(await repository.listRoadmapItems("producta")).toStrictEqual([
        { ...coLeadItem, phase: { en: "Live", cy: "Beta" } },
        laterWork,
      ])
    })

    describe("Last updated (STY-036)", () => {
      it.each([
        ["sets", "2026-11-10", "2026-11-10"],
        ["clears", "", null],
      ] as const)(
        "%s the date, keeping every other field (S2, S5)",
        async (_case, value, read) => {
          const repository = setup.withRoadmaps(roadmaps, items)

          const outcome = await repository.publishRoadmapChanges("producta", {
            ...NO_CHANGES,
            roadmap: { lastUpdated: change("2026-10-01", value) },
          })

          expect(settled(outcome)).toEqual({ status: "published" })
          expect(await repository.listRoadmaps()).toStrictEqual(
            withProductA({ lastUpdated: read }),
          )
        },
      )

      it("refuses a date a co-lead changed, writing nothing (S9)", async () => {
        const coLeadRoadmaps = withProductA({ lastUpdated: "2026-11-01" })
        const repository = setup.withRoadmaps(coLeadRoadmaps, items)

        await expect(
          repository.publishRoadmapChanges("producta", {
            ...NO_CHANGES,
            roadmap: { lastUpdated: change("2026-10-01", "2026-11-10") },
          }),
        ).resolves.toEqual({
          status: "refused",
          conflicts: [
            {
              subject: "roadmap",
              field: "lastUpdated",
              base: "2026-10-01",
              pending: "2026-11-10",
              current: "2026-11-01",
            },
          ],
          missingItems: [],
        })
        expect(await repository.listRoadmaps()).toStrictEqual(coLeadRoadmaps)
      })

      it("writes today's date, ticked, over a co-lead's, beside the other edits (S6, S9)", async () => {
        const repository = setup.withRoadmaps(
          withProductA({ lastUpdated: "2026-11-01" }),
          items,
        )

        const outcome = await repository.publishRoadmapChanges(
          "producta",
          markedUpdated(
            { ...NO_CHANGES, roadmap: { statusLabel: change("Beta", "Live") } },
            "2026-11-13",
          ),
        )

        expect(settled(outcome)).toEqual({ status: "published" })
        expect(await repository.listRoadmaps()).toStrictEqual(
          withProductA({
            statusLabel: { en: "Live", cy: "" },
            lastUpdated: "2026-11-13",
          }),
        )
      })
    })

    describe("a placement (STY-031)", () => {
      it("moves an item by its placement alone when it is already last there (S6; STY-051 S5)", async () => {
        const repository = setup.withRoadmaps(roadmaps, items)

        const outcome = await repository.publishRoadmapChanges("producta", {
          ...NO_CHANGES,
          items: [
            edit(laterWork, 1, {
              placement: change("later", "recently-delivered"),
            }),
          ],
        })

        expect(settled(outcome)).toEqual({ status: "published" })
        expect(await repository.listRoadmapItems("producta")).toStrictEqual([
          everyField,
          { ...laterWork, placement: "recently-delivered" },
        ])
      })

      it("refuses a co-lead's other move, writing nothing (S8)", async () => {
        const movedElsewhere = { ...everyField, placement: "next" } as const
        const repository = setup.withRoadmaps(roadmaps, {
          producta: [movedElsewhere],
        })
        const move = edit(everyField, 0, {
          placement: change("recently-delivered", "now"),
        })

        const outcome = await repository.publishRoadmapChanges("producta", {
          ...NO_CHANGES,
          items: [move],
        })

        expect(outcome).toEqual({
          status: "refused",
          conflicts: [
            {
              subject: "item",
              item: move,
              field: "placement",
              base: "recently-delivered",
              pending: "now",
              current: "next",
            },
          ],
          missingItems: [],
        })
        expect(await repository.listRoadmapItems("producta")).toStrictEqual([
          movedElsewhere,
        ])
      })

      it("moves an item over a co-lead's change to another field, keeping it (S8)", async () => {
        const described = {
          ...everyField,
          expectedOutcome: { en: "Theirs", cy: "" },
        }
        const repository = setup.withRoadmaps(roadmaps, {
          producta: [described],
        })

        const outcome = await repository.publishRoadmapChanges("producta", {
          ...NO_CHANGES,
          items: [
            edit(everyField, 0, {
              placement: change("recently-delivered", "now"),
            }),
          ],
        })

        expect(settled(outcome)).toEqual({ status: "published" })
        expect(await repository.listRoadmapItems("producta")).toStrictEqual([
          { ...described, placement: "now" },
        ])
      })
    })

    describe("organisations (STY-034)", () => {
      const forCardiff = {
        ...laterWork,
        id: id("cardiffx"),
        organisationIds: [id("cavuhb")],
      }
      /** Each item's organisations as a set, whatever order the read gives them in. */
      const organisationsOf = async (repository: RoadmapRepository) =>
        (await repository.listRoadmapItems("producta")).map((item) =>
          [...item.organisationIds].sort(),
        )
      const choice = edit(forCardiff, 0, {
        organisationIds: change(id("cavuhb"), `${id("cavuhb")},${id("sbuhb")}`),
      })

      it("writes a chosen set (S4, S5)", async () => {
        const repository = setup.withRoadmaps(roadmaps, {
          producta: [forCardiff],
        })

        const outcome = await repository.publishRoadmapChanges("producta", {
          ...NO_CHANGES,
          items: [
            edit(forCardiff, 0, {
              organisationIds: change(
                id("cavuhb"),
                `${id("national")},${id("sbuhb")}`,
              ),
            }),
          ],
        })

        expect(settled(outcome)).toEqual({ status: "published" })
        expect(await organisationsOf(repository)).toEqual([
          [id("national"), id("sbuhb")],
        ])
      })

      it("writes none chosen as no organisations (S5)", async () => {
        const repository = setup.withRoadmaps(roadmaps, {
          producta: [forCardiff],
        })

        await repository.publishRoadmapChanges("producta", {
          ...NO_CHANGES,
          items: [
            edit(forCardiff, 0, { organisationIds: change(id("cavuhb"), "") }),
          ],
        })

        expect(await organisationsOf(repository)).toEqual([[]])
      })

      it("refuses a co-lead's other set, writing nothing (S7)", async () => {
        const repository = setup.withRoadmaps(roadmaps, {
          producta: [{ ...forCardiff, organisationIds: [id("bcuhb")] }],
        })

        const outcome = await repository.publishRoadmapChanges("producta", {
          ...NO_CHANGES,
          items: [choice],
        })

        expect(outcome).toEqual({
          status: "refused",
          conflicts: [
            {
              subject: "item",
              item: choice,
              field: "organisationIds",
              base: id("cavuhb"),
              pending: `${id("cavuhb")},${id("sbuhb")}`,
              current: id("bcuhb"),
            },
          ],
          missingItems: [],
        })
        expect(await organisationsOf(repository)).toEqual([[id("bcuhb")]])
      })

      it("takes a co-lead's same set, in another order, as published (S7)", async () => {
        const repository = setup.withRoadmaps(roadmaps, {
          producta: [
            { ...forCardiff, organisationIds: [id("cavuhb"), id("sbuhb")] },
          ],
        })

        const outcome = await repository.publishRoadmapChanges("producta", {
          ...NO_CHANGES,
          items: [
            edit(forCardiff, 0, {
              organisationIds: change(
                id("cavuhb"),
                `${id("sbuhb")},${id("cavuhb")}`,
              ),
            }),
          ],
        })

        expect(settled(outcome)).toEqual({ status: "published" })
        expect(await organisationsOf(repository)).toEqual([
          [id("cavuhb"), id("sbuhb")],
        ])
      })
    })

    describe("tags (STY-037)", () => {
      const booking = {
        ...laterWork,
        id: id("bookingx"),
        tags: [tag("Patients"), tag("Video consultations")],
      }
      const BASE = "Patients, Video consultations"
      const retag = (value: string) =>
        edit(booking, 0, { tags: change(BASE, value) })

      it("writes the tags, in English alone, keeping the item's other fields (S12)", async () => {
        const repository = setup.withRoadmaps(roadmaps, {
          producta: [everyField, booking],
        })

        const outcome = await repository.publishRoadmapChanges("producta", {
          ...NO_CHANGES,
          items: [retag("Patients, Video appointments, Carers")],
        })

        expect(settled(outcome)).toEqual({ status: "published" })
        const [first, retagged] = await repository.listRoadmapItems("producta")
        expect(first).toStrictEqual(everyField)
        expect(retagged && tagNames(retagged)).toEqual([
          "Carers",
          "Patients",
          "Video appointments",
        ])
        expect(retagged?.tags.every(({ cy }) => cy === "")).toBe(true)
        expect({ ...retagged, tags: [] }).toStrictEqual({
          ...booking,
          tags: [],
        })
      })

      it("writes no tags as none (S12)", async () => {
        const repository = setup.withRoadmaps(roadmaps, {
          producta: [booking],
        })

        await repository.publishRoadmapChanges("producta", {
          ...NO_CHANGES,
          items: [retag("")],
        })

        expect(await repository.listRoadmapItems("producta")).toStrictEqual([
          { ...booking, tags: [] },
        ])
      })

      it("refuses a co-lead's other tags, writing nothing (S13)", async () => {
        const theirs = {
          ...booking,
          tags: [tag("Patients"), tag("Wheelchair users")],
        }
        const repository = setup.withRoadmaps(roadmaps, { producta: [theirs] })
        const mine = retag("Patients, Carers")

        const outcome = await repository.publishRoadmapChanges("producta", {
          ...NO_CHANGES,
          items: [mine],
        })

        expect(outcome).toMatchObject({
          status: "refused",
          conflicts: [
            {
              subject: "item",
              item: mine,
              field: "tags",
              base: BASE,
              pending: "Patients, Carers",
              current: "Patients, Wheelchair users",
            },
          ],
          missingItems: [],
        })
        expect(await repository.listRoadmapItems("producta")).toStrictEqual([
          theirs,
        ])
      })

      it("takes a co-lead's same tags as published (S13)", async () => {
        const repository = setup.withRoadmaps(roadmaps, {
          producta: [{ ...booking, tags: [tag("Carers"), tag("Patients")] }],
        })

        const outcome = await repository.publishRoadmapChanges("producta", {
          ...NO_CHANGES,
          items: [retag("Carers, Patients")],
        })

        expect(settled(outcome)).toEqual({ status: "published" })
      })
    })

    describe("details (STY-039)", () => {
      const detailed = (...lines: [string, number][]) => ({
        en: lines.map(([text, level]) => ({ text, level })),
        cy: [],
      })
      const video = {
        ...laterWork,
        id: id("videoxxx"),
        details: detailed(["Follow-up appointments", 0], ["Dermatology", 1]),
      }
      const BASE = "Follow-up appointments\n- Dermatology"
      const MINE =
        "Follow-up appointments\n- Dermatology\n-- Adult clinics first\nIn person"
      const redetail = (value: string) =>
        edit(video, 0, { details: change(BASE, value) })
      const detailsOf = async (repository: RoadmapRepository) =>
        (await repository.listRoadmapItems("producta")).map(
          ({ details, hasWelshDetails }) => ({ details, hasWelshDetails }),
        )

      it("writes the details in order, each at its level, in English alone, keeping the item's other fields (S14)", async () => {
        const repository = setup.withRoadmaps(roadmaps, {
          producta: [everyField, video],
        })

        const outcome = await repository.publishRoadmapChanges("producta", {
          ...NO_CHANGES,
          items: [redetail(MINE)],
        })

        expect(settled(outcome)).toEqual({ status: "published" })
        expect(await repository.listRoadmapItems("producta")).toStrictEqual([
          everyField,
          {
            ...video,
            details: detailed(
              ["Follow-up appointments", 0],
              ["Dermatology", 1],
              ["Adult clinics first", 2],
              ["In person", 0],
            ),
          },
        ])
      })

      it("writes no details as none (S14)", async () => {
        const repository = setup.withRoadmaps(roadmaps, { producta: [video] })

        await repository.publishRoadmapChanges("producta", {
          ...NO_CHANGES,
          items: [redetail("")],
        })

        expect(await detailsOf(repository)).toEqual([
          { details: { en: [], cy: [] }, hasWelshDetails: false },
        ])
      })

      it("refuses a co-lead's other details, writing nothing (S15)", async () => {
        const theirs = detailed(["Follow-up appointments", 0], ["Diabetes", 1])
        const repository = setup.withRoadmaps(roadmaps, {
          producta: [{ ...video, details: theirs }],
        })
        const mine = redetail(MINE)

        const outcome = await repository.publishRoadmapChanges("producta", {
          ...NO_CHANGES,
          items: [mine],
        })

        expect(outcome).toEqual({
          status: "refused",
          conflicts: [
            {
              subject: "item",
              item: mine,
              field: "details",
              base: BASE,
              pending: MINE,
              current: "Follow-up appointments\n- Diabetes",
            },
          ],
          missingItems: [],
        })
        expect(await detailsOf(repository)).toEqual([
          { details: theirs, hasWelshDetails: false },
        ])
      })
    })

    describe("a family or category (STY-028)", () => {
      const { medicines } = fixtures

      it("copies a chosen family's names and colour from its list, and blanks no category (S2, S3)", async () => {
        const repository = setup.withRoadmaps(roadmaps, items)

        const outcome = await repository.publishRoadmapChanges(
          "producta",
          roadmapOnly({
            familyId: change(id("fc29g5b9"), id("vdkxj63m")),
            categoryId: change(id("khzpchkh"), ""),
          }),
        )

        expect(settled(outcome)).toEqual({ status: "published" })
        expect(await repository.listRoadmaps()).toStrictEqual(
          withProductA({
            family: medicines.name,
            familyId: medicines.id,
            colour: medicines.colour,
            category: null,
            categoryId: null,
          }),
        )
      })

      it("refuses a family a co-lead moved, by its ID, writing nothing (S5)", async () => {
        const coLeadRoadmaps = withProductA({
          family: medicines.name,
          familyId: medicines.id,
          colour: medicines.colour,
        })
        const repository = setup.withRoadmaps(coLeadRoadmaps, items)

        const outcome = await repository.publishRoadmapChanges(
          "producta",
          roadmapOnly({ familyId: change(id("fc29g5b9"), "") }),
        )

        expect(outcome).toEqual({
          status: "refused",
          conflicts: [
            {
              subject: "roadmap",
              field: "familyId",
              base: id("fc29g5b9"),
              pending: "",
              current: id("vdkxj63m"),
            },
          ],
          missingItems: [],
        })
        expect(await repository.listRoadmaps()).toStrictEqual(coLeadRoadmaps)
      })
    })

    it("refuses an edited item that is no longer there (S9)", async () => {
      const repository = setup.withRoadmaps(roadmaps, {
        producta: [laterWork],
      })
      const gone = edit(everyField, 0, { phase: change("Beta", "Live") })

      const outcome = await repository.publishRoadmapChanges("producta", {
        ...NO_CHANGES,
        roadmap: { statusLabel: change("Beta", "Live") },
        items: [gone],
      })

      expect(outcome).toEqual({
        status: "refused",
        conflicts: [],
        missingItems: [gone],
      })
      expect(await repository.listRoadmaps()).toStrictEqual(roadmaps)
      expect(await repository.listRoadmapItems("producta")).toStrictEqual([
        laterWork,
      ])
    })

    it("says a roadmap that is no longer listed is not found (S9)", async () => {
      const repository = setup.withRoadmaps(roadmaps, items)

      await expect(
        repository.publishRoadmapChanges(
          "unknown",
          roadmapOnly({ statusLabel: change("Beta", "Live") }),
        ),
      ).resolves.toEqual({ status: "roadmap-not-found" })
    })

    it("publishes without writing when nothing differs from what was loaded", async () => {
      const repository = setup.withRoadmaps(roadmaps, items)

      const outcome = await repository.publishRoadmapChanges("producta", {
        ...NO_CHANGES,
        roadmap: { statusLabel: change("Beta", " Beta ") },
        items: [
          edit(laterWork, 1, { title: change("Later work", "Later work") }),
        ],
      })

      expect(settled(outcome)).toEqual({ status: "published" })
      expect(await repository.listRoadmapItems("producta")).toStrictEqual(
        items.producta,
      )
    })

    it.each(["forbidden", "unauthenticated"] as const)(
      "rejects with a %s AppError when the write is refused, writing nothing (S10)",
      async (kind) => {
        const repository = setup.withRoadmaps(roadmaps, items, {
          write: { fails: kind },
        })

        await expect(
          repository.publishRoadmapChanges(
            "producta",
            roadmapOnly({ statusLabel: change("Beta", "Live") }),
          ),
        ).rejects.toMatchObject({ kind, retryable: false })
        expect(await repository.listRoadmaps()).toStrictEqual(roadmaps)
        expect(await repository.listRoadmapItems("producta")).toStrictEqual(
          items.producta,
        )
      },
    )

    it("rejects with the abort reason when the signal is already aborted, writing nothing (S10)", async () => {
      const repository = setup.withRoadmaps(roadmaps, items)
      const reason = new DOMException("Cancelled by test", "AbortError")

      await expect(
        repository.publishRoadmapChanges(
          "producta",
          roadmapOnly({ statusLabel: change("Beta", "Live") }),
          { signal: AbortSignal.abort(reason) },
        ),
      ).rejects.toBe(reason)
      expect(await repository.listRoadmaps()).toStrictEqual(roadmaps)
    })
  })
}

function describeFamilyChanges(setup: RoadmapRepositoryContractSetup): void {
  const { roadmaps, singleRecord, medicines, productB } = contractFixtures(
    setup.dataSource,
  )
  const recolour = (overrides: Partial<FamilyEdit> = {}): FamilyEdit => ({
    family: medicines,
    changes: { colour: "#00796b" },
    members: ["product-b-2027"],
    ...overrides,
  })
  /** The families as a set, by English name, whatever order the list gives them in. */
  const byName = (families: readonly Family[] | null) =>
    [...(families ?? [])].sort((a, b) => a.name.en.localeCompare(b.name.en))

  describe("adding a family (STY-029)", () => {
    it("adds it with a new ID and no Welsh name (S2)", async () => {
      const repository = setup.withRoadmaps(roadmaps)

      const outcome = await repository.addFamily({
        name: "Screening",
        colour: "#00796b",
      })

      const added = {
        id: expect.stringMatching(/\S/) as string,
        name: { en: "Screening", cy: "" },
        colour: "#00796b",
      }
      expect(outcome).toEqual({ status: "saved", family: added })
      expect(byName(await repository.listFamilies())).toEqual([
        medicines,
        added,
        singleRecord,
      ])
      expect(await repository.listRoadmaps()).toStrictEqual(roadmaps)
    })
  })

  describe("changing a family (STY-029)", () => {
    it("renames and recolours it and every roadmap in it, keeping Welsh (S3, S9)", async () => {
      const repository = setup.withRoadmaps(roadmaps)
      const changed = {
        ...medicines,
        name: { en: "Medicines", cy: medicines.name.cy },
        colour: "#00796b",
      }

      const outcome = await repository.changeFamily(
        recolour({ changes: { name: "Medicines", colour: "#00796b" } }),
      )

      expect(outcome).toEqual({ status: "saved", family: changed })
      expect(await repository.listFamilies()).toStrictEqual([
        changed,
        singleRecord,
      ])
      expect(await repository.listRoadmaps()).toStrictEqual([
        roadmaps[0],
        inStep({ ...productB, family: changed.name, colour: "#00796b" }),
        roadmaps[2],
      ])
    })

    it("changes a family no roadmap is in, alone", async () => {
      const [template, , productA] = roadmaps
      const alone = [
        template,
        inStep({ ...productA, family: null, familyId: null, colour: null }),
      ]
      const repository = setup.withRoadmaps(
        alone,
        {},
        { families: [medicines, singleRecord] },
      )

      await expect(
        repository.changeFamily({
          family: singleRecord,
          changes: { name: "Shared Care Record" },
          members: [],
        }),
      ).resolves.toMatchObject({ status: "saved" })
      expect(await repository.listFamilies()).toStrictEqual([
        medicines,
        { ...singleRecord, name: { en: "Shared Care Record", cy: "" } },
      ])
      expect(await repository.listRoadmaps()).toStrictEqual(alone)
    })

    it("refuses a field a co-lead changed, writing nothing (S5)", async () => {
      const repository = setup.withRoadmaps(roadmaps)
      const loaded = { ...medicines, colour: "#ff0000" }

      await expect(
        repository.changeFamily(recolour({ family: loaded })),
      ).resolves.toEqual({
        status: "refused",
        conflicts: [
          {
            field: "colour",
            base: "#ff0000",
            pending: "#00796b",
            current: "#006747",
          },
        ],
      })
      expect(await repository.listRoadmaps()).toStrictEqual(roadmaps)
    })

    it("refuses a name another family has, in any letter case, writing nothing (S6)", async () => {
      const repository = setup.withRoadmaps(roadmaps)

      await expect(
        repository.changeFamily(
          recolour({ changes: { name: "SINGLE RECORD" } }),
        ),
      ).resolves.toEqual({ status: "name-taken" })
      await expect(
        repository.addFamily({ name: "single record", colour: "#00796b" }),
      ).resolves.toEqual({ status: "name-taken" })
      expect(await repository.listFamilies()).toStrictEqual([
        medicines,
        singleRecord,
      ])
      expect(await repository.listRoadmaps()).toStrictEqual(roadmaps)
    })

    it("says a family no longer listed is not found", async () => {
      const repository = setup.withRoadmaps(
        roadmaps,
        {},
        { families: [singleRecord] },
      )

      await expect(repository.changeFamily(recolour())).resolves.toEqual({
        status: "family-not-found",
      })
    })
  })

  describe("adding or changing a family", () => {
    const calls = [
      [
        "adding",
        (repository: RoadmapRepository, signal?: AbortSignal) =>
          repository.addFamily(
            { name: "Screening", colour: "#00796b" },
            { signal },
          ),
      ],
      [
        "changing",
        (repository: RoadmapRepository, signal?: AbortSignal) =>
          repository.changeFamily(recolour(), { signal }),
      ],
    ] as const

    it.each(calls)(
      "rejects %s with a forbidden AppError when the write is refused, writing nothing",
      async (_, call) => {
        const repository = setup.withRoadmaps(
          roadmaps,
          {},
          { write: { fails: "forbidden" } },
        )

        await expect(call(repository)).rejects.toMatchObject({
          kind: "forbidden",
        })
        expect(await repository.listFamilies()).toStrictEqual([
          medicines,
          singleRecord,
        ])
      },
    )

    it.each(calls)(
      "rejects %s with the abort reason when the signal is already aborted",
      async (_, call) => {
        const repository = setup.withRoadmaps(roadmaps)
        const reason = new DOMException("Cancelled by test", "AbortError")

        await expect(call(repository, AbortSignal.abort(reason))).rejects.toBe(
          reason,
        )
        expect(await repository.listFamilies()).toStrictEqual([
          medicines,
          singleRecord,
        ])
      },
    )
  })
}

function describeListMatch(setup: RoadmapRepositoryContractSetup): void {
  const { id } = setup.dataSource
  // In step, as every fixture is: a row out of step is built by each adapter's own tests.
  const inStepRoadmap = createTestRoadmap("producta", "Product A roadmap", {
    itemsLocation: id("producta"),
    family: { en: "Single Record", cy: "" },
    familyId: id("fc29g5b9"),
    colour: "#12a3c9",
    category: { en: "GP & Community Services", cy: "" },
    categoryId: id("khzpchkh"),
  })
  const other = createTestRoadmap("product-b-2027", "Product B", {
    itemsLocation: id("product-b-2027"),
    family: { en: "Medicines & Diagnostics", cy: "" },
    familyId: id("vdkxj63m"),
    colour: "#006747",
  })
  const loaded = { ...inStepRoadmap, colour: "#325083", outOfStep: true }

  describe("making a roadmap match its lists (STY-030)", () => {
    it("writes nothing when the roadmap is already in step, or changed since it loaded (S4)", async () => {
      const repository = setup.withRoadmaps([other, inStepRoadmap])

      await expect(repository.matchRoadmapToLists(loaded)).resolves.toEqual({
        status: "changed",
        roadmap: inStepRoadmap,
      })
      expect(await repository.listRoadmaps()).toStrictEqual([
        other,
        inStepRoadmap,
      ])
    })

    it("says so when the roadmap is no longer listed", async () => {
      const repository = setup.withRoadmaps([other])

      await expect(repository.matchRoadmapToLists(loaded)).resolves.toEqual({
        status: "roadmap-not-found",
      })
    })
  })
}
