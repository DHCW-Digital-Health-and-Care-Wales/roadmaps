import { describe, expect, it } from "vitest"

import { orderedItem } from "../placement-order"
import {
  type FieldChange,
  type ItemRemoval,
  NO_CHANGES,
  type RoadmapChanges,
} from "../roadmap-changes"
import type { RoadmapItem } from "../roadmap-item"
import type { RoadmapRepository } from "../roadmap-repository"
import {
  type ContractDataSource,
  SPREADSHEET_DATA_SOURCE,
} from "./contract-data-source"
import { settled } from "./contract-outcome"
import { CO_LEAD_VALUE } from "./contract-write"
import type { RoadmapRepositoryContractSetup } from "./roadmap-repository-contract"
import type { SpreadsheetRepositoryContractSetup } from "./spreadsheet-repository-contract"
import { NEW_CLINIC } from "./test-new-item"
import { createTestRoadmap } from "./test-roadmap"
import { createTestRoadmapItem } from "./test-roadmap-item"

const change = (base: string, value: string): FieldChange => ({ base, value })

const removing = (
  removals: ItemRemoval[],
  changes: Partial<RoadmapChanges> = {},
): RoadmapChanges => ({ ...NO_CHANGES, ...changes, removals })

/**
 * Product A, published, as the page loaded it, beside Product B, held by `id`; Product
 * A's items, each with its ID, so a publish gives none a new one.
 */
function fixtures({ id }: ContractDataSource) {
  const live = createTestRoadmap("producta", "Product A", {
    itemsLocation: id("producta"),
    statusLabel: { en: "Beta", cy: "" },
  })
  const faxes = createTestRoadmapItem("Fax referrals", {
    id: id("m4t8vzcd"),
    description: { en: "Referrals by fax.", cy: "" },
  })
  const removingFaxes: ItemRemoval = { item: faxes, position: 1 }
  const booking = createTestRoadmapItem("Online booking", {
    id: id("k7q2xwbn"),
    phase: { en: "Beta", cy: "Beta" },
  })
  const reminders = createTestRoadmapItem("Text reminders", {
    id: id("pdq3n8sw"),
    placement: "later",
  })
  return {
    live,
    other: createTestRoadmap("productb", "Product B", {
      itemsLocation: id("productb"),
    }),
    booking,
    faxes,
    reminders,
    items: { producta: [booking, faxes, reminders] },
    removingFaxes,
    /** The removal of `faxes` beside a change to the roadmap's status label. */
    withStatus: removing([removingFaxes], {
      roadmap: { statusLabel: change("Beta", "Live") },
    }),
    liveStatus: { ...live, statusLabel: { en: "Live", cy: "" } },
  }
}

/**
 * Publishing a roadmap's removed items (STY-070), as every `RoadmapRepository` does it:
 * called from `describeRoadmapRepositoryContract`.
 */
export function describeRemovedItems(
  setup: RoadmapRepositoryContractSetup,
): void {
  const { id } = setup.dataSource
  const {
    live,
    other,
    booking,
    faxes,
    reminders,
    items,
    removingFaxes,
    withStatus,
    liveStatus,
  } = fixtures(setup.dataSource)

  /** `NEW_CLINIC` under an ID `repository` gives, and the item a read then gives. */
  function newClinic(repository: RoadmapRepository) {
    const newItem = { ...NEW_CLINIC, id: repository.newItemId() }
    const read = createTestRoadmapItem("Choose a clinic closer to home", {
      id: newItem.id,
      placement: "next",
    })
    return { newItem, read }
  }

  describe("publishing a removed item (STY-070)", () => {
    it("deletes it, leaving every other item and roadmap as it was (S2, S7)", async () => {
      const repository = setup.withRoadmaps([live, other], items)

      expect(
        settled(
          await repository.publishRoadmapChanges(
            "producta",
            removing([removingFaxes]),
          ),
        ),
      ).toEqual({ status: "published" })
      expect(await repository.listRoadmapItems("producta")).toStrictEqual([
        booking,
        reminders,
      ])
      expect(await repository.listRoadmaps()).toStrictEqual([live, other])
    })

    it("deletes it in the one write with every other change, its own edits left unwritten (S1, S2)", async () => {
      const repository = setup.withRoadmaps([live, other], items)
      const clinic = newClinic(repository)

      const outcome = await repository.publishRoadmapChanges(
        "producta",
        removing([removingFaxes], {
          roadmap: { statusLabel: change("Beta", "Live") },
          items: [
            {
              item: faxes,
              position: 1,
              fields: { phase: change("", "Live") },
            },
            {
              item: booking,
              position: 0,
              fields: { phase: change("Beta", "Live") },
            },
            {
              item: reminders,
              position: 2,
              fields: { placement: change("later", "now") },
            },
          ],
          newItems: [clinic.newItem],
        }),
      )

      expect(settled(outcome)).toEqual({ status: "published" })
      expect(await repository.listRoadmaps()).toStrictEqual([liveStatus, other])
      expect(await repository.listRoadmapItems("producta")).toStrictEqual([
        { ...booking, phase: { en: "Live", cy: "Beta" } },
        { ...reminders, placement: "now" },
        clinic.read,
      ])
    })

    it.each([
      ["alone", false],
      ["beside a new one", true],
    ])(
      "leaves the roadmap no items but new ones once each is removed, %s (S3)",
      async (_, withNew) => {
        const repository = setup.withRoadmaps([live, other], items)
        const clinic = newClinic(repository)

        expect(
          settled(
            await repository.publishRoadmapChanges(
              "producta",
              removing(
                [
                  { item: booking, position: 0 },
                  removingFaxes,
                  { item: reminders, position: 2 },
                ],
                { newItems: withNew ? [clinic.newItem] : [] },
              ),
            ),
          ),
        ).toEqual({ status: "published" })
        expect(await repository.listRoadmapItems("producta")).toStrictEqual(
          withNew ? [clinic.read] : [],
        )
      },
    )

    it("leaves the removed item out of its placement's pending order (S1)", async () => {
      const now = (title: string, name: string) =>
        createTestRoadmapItem(title, { id: id(name) })
      const a = now("A", "aidxxxxx")
      const b = now("B", "bidxxxxx")
      const c = now("C", "cidxxxxx")
      const repository = setup.withRoadmaps([live, other], {
        producta: [a, b, c],
      })

      expect(
        settled(
          await repository.publishRoadmapChanges(
            "producta",
            removing([{ item: b, position: 1 }], {
              orders: [
                {
                  placement: "now",
                  base: [a, b, c].map(orderedItem),
                  items: [c, b, a].map((each) =>
                    orderedItem(each, [a, b, c].indexOf(each)),
                  ),
                },
              ],
            }),
          ),
        ),
      ).toEqual({ status: "published" })
      expect(await repository.listRoadmapItems("producta")).toStrictEqual([
        c,
        a,
      ])
    })

    describe("a co-lead's change to the item (S4)", () => {
      it.each<[string, Partial<RoadmapItem>, string, string, string]>([
        [
          "its description",
          { description: { en: "Referrals by secure email.", cy: "" } },
          "description",
          "Referrals by fax.",
          "Referrals by secure email.",
        ],
        ["its horizon", { placement: "later" }, "placement", "now", "later"],
        [
          "its Welsh title alone",
          { title: { en: "Fax referrals", cy: "Atgyfeiriadau ffacs" } },
          "title",
          "Fax referrals",
          "Fax referrals",
        ],
      ])(
        "writes nothing when they changed %s, and says which field, loaded beside current",
        async (_, changed, field, base, current) => {
          const theirs = { ...faxes, ...changed }
          const repository = setup.withRoadmaps([live, other], {
            producta: [booking, theirs, reminders],
          })

          await expect(
            repository.publishRoadmapChanges("producta", withStatus),
          ).resolves.toEqual({
            status: "refused",
            conflicts: [
              {
                subject: "removal",
                removal: removingFaxes,
                current: theirs,
                fields: [{ field, base, current }],
              },
            ],
            missingItems: [],
          })
          expect(await repository.listRoadmaps()).toStrictEqual([live, other])
          expect(await repository.listRoadmapItems("producta")).toStrictEqual([
            booking,
            theirs,
            reminders,
          ])
        },
      )

      it("deletes it wherever a co-lead's reorder has put it, which is no conflict", async () => {
        const repository = setup.withRoadmaps([live, other], {
          producta: [faxes, booking, reminders],
        })

        expect(
          settled(
            await repository.publishRoadmapChanges("producta", withStatus),
          ),
        ).toEqual({ status: "published" })
        expect(await repository.listRoadmapItems("producta")).toStrictEqual([
          booking,
          reminders,
        ])
      })
    })

    describe("an item already gone (S5)", () => {
      it("counts one whose ID no row holds as removed, and publishes the rest", async () => {
        const repository = setup.withRoadmaps([live, other], {
          producta: [booking, reminders],
        })

        expect(
          settled(
            await repository.publishRoadmapChanges("producta", withStatus),
          ),
        ).toEqual({ status: "published" })
        expect(await repository.listRoadmaps()).toStrictEqual([
          liveStatus,
          other,
        ])
        expect(await repository.listRoadmapItems("producta")).toStrictEqual([
          booking,
          reminders,
        ])
      })
    })

    it("deletes it with the roadmap's published state, in one write (“Save and publish”)", async () => {
      const draft = { ...live, published: false }
      const repository = setup.withRoadmaps([draft, other], items)

      await expect(
        repository.setRoadmapPublished(draft, {
          published: true,
          changes: removing([removingFaxes]),
        }),
      ).resolves.toEqual({ status: "set" })
      expect(await repository.listRoadmaps()).toStrictEqual([live, other])
      expect(await repository.listRoadmapItems("producta")).toStrictEqual([
        booking,
        reminders,
      ])
    })
  })
}

/**
 * Publishing a roadmap's removed items (STY-070) where a spreadsheet's rows decide it:
 * an item without an ID, found at its position, and answers lost to the network. Called
 * from `describeSpreadsheetRepositoryContract`.
 */
export function describeSpreadsheetRemovedItems(
  setup: SpreadsheetRepositoryContractSetup,
): void {
  const {
    live,
    other,
    booking,
    faxes,
    reminders,
    items,
    removingFaxes,
    withStatus,
  } = fixtures(SPREADSHEET_DATA_SOURCE)
  const letters = createTestRoadmapItem("Letters by email")

  describe("publishing a removed item (STY-070)", () => {
    it("deletes an item without an ID found at its position (S2)", async () => {
      const repository = setup.withRoadmaps([live, other], {
        producta: [booking, letters, reminders],
      })

      await expect(
        repository.publishRoadmapChanges(
          "producta",
          removing([{ item: letters, position: 1 }]),
        ),
      ).resolves.toEqual({ status: "published" })
      expect(await repository.listRoadmapItems("producta")).toStrictEqual([
        booking,
        reminders,
      ])
    })

    describe("an item already gone (S5)", () => {
      it("writes nothing, saying which item, for one without an ID a co-lead edited", async () => {
        const removal = { item: letters, position: 1 }
        const theirs = { ...letters, phase: { en: "Beta", cy: "" } }
        const repository = setup.withRoadmaps([live, other], {
          producta: [booking, theirs, reminders],
        })

        const outcome = await repository.publishRoadmapChanges(
          "producta",
          removing([removal], {
            roadmap: { statusLabel: change("Beta", "Live") },
          }),
        )

        expect(outcome).toEqual({
          status: "refused",
          conflicts: [],
          missingItems: [removal],
        })
        expect(outcome.status === "refused" && outcome.missingItems[0]).toBe(
          removal,
        )
        expect(await repository.listRoadmaps()).toStrictEqual([live, other])
      })
    })

    describe("a write whose answer is lost (S6)", () => {
      it("is published when a re-read finds the item gone and every other write held", async () => {
        const repository = setup.withRoadmaps([live, other], items, {
          write: { lost: "applied" },
        })

        await expect(
          repository.publishRoadmapChanges("producta", withStatus),
        ).resolves.toEqual({ status: "published" })
        expect(await repository.listRoadmapItems("producta")).toStrictEqual([
          booking,
          reminders,
        ])
      })

      it("is published when a re-read finds an item without an ID gone from its position", async () => {
        const repository = setup.withRoadmaps(
          [live, other],
          { producta: [booking, letters, reminders] },
          { write: { lost: "applied" } },
        )

        await expect(
          repository.publishRoadmapChanges(
            "producta",
            removing([{ item: letters, position: 1 }]),
          ),
        ).resolves.toEqual({ status: "published" })
      })

      it.each([
        ["with another change", withStatus],
        ["alone", removing([removingFaxes])],
        [
          "of an item without an ID",
          removing([{ item: letters, position: 2 }]),
        ],
      ])(
        "rejects with a network AppError when a re-read finds nothing written, a removal %s",
        async (_, changes) => {
          const before = [booking, faxes, letters, reminders]
          const repository = setup.withRoadmaps(
            [live, other],
            { producta: before },
            { write: { lost: "not-applied" } },
          )

          await expect(
            repository.publishRoadmapChanges("producta", changes),
          ).rejects.toMatchObject({ kind: "network" })
          expect(await repository.listRoadmapItems("producta")).toStrictEqual(
            before,
          )
        },
      )

      it("is unconfirmed when a re-read finds the item gone, but a co-lead's value where an edit was written", async () => {
        const repository = setup.withRoadmaps([live, other], items, {
          write: { lost: "partly-applied" },
        })

        await expect(
          repository.publishRoadmapChanges("producta", withStatus),
        ).resolves.toEqual({ status: "unconfirmed" })
        expect(await repository.listRoadmaps()).toStrictEqual([
          { ...live, statusLabel: { en: CO_LEAD_VALUE, cy: "" } },
          other,
        ])
      })

      it("is unconfirmed when the re-read fails", async () => {
        const repository = setup.withRoadmaps([live, other], items, {
          write: { lost: "reread-fails" },
        })

        await expect(
          repository.publishRoadmapChanges("producta", withStatus),
        ).resolves.toEqual({ status: "unconfirmed" })
      })
    })
  })
}
