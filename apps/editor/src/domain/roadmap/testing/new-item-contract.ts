import { describe, expect, it } from "vitest"

import {
  type NewItem,
  NO_CHANGES,
  organisationIdsValue,
  type RoadmapChanges,
} from "../roadmap-changes"
import type { RoadmapItem } from "../roadmap-item"
import type { RoadmapRepository } from "../roadmap-repository"
import { change } from "./contract-changes"
import {
  type ContractDataSource,
  SPREADSHEET_DATA_SOURCE,
} from "./contract-data-source"
import { settled } from "./contract-outcome"
import { CO_LEAD_VALUE } from "./contract-write"
import type { RoadmapRepositoryContractSetup } from "./roadmap-repository-contract"
import type { SpreadsheetRepositoryContractSetup } from "./spreadsheet-repository-contract"
import { addingItems, NEW_CLINIC, NEW_LETTERS } from "./test-new-item"
import { createTestRoadmap } from "./test-roadmap"
import { createTestRoadmapItem } from "./test-roadmap-item"

/** An item's tags' English names, as a set: an order is only a data source's. */
const tagNames = ({ tags }: RoadmapItem) => tags.map(({ en }) => en).sort()

/**
 * Product A, published, as the page loaded it, the same not published, and Product B,
 * held by `id`; Product A's items, each with its ID, so a publish gives none a new one.
 */
function fixtures({ id }: ContractDataSource) {
  const live = createTestRoadmap("producta", "Product A", {
    itemsLocation: id("producta"),
    statusLabel: { en: "Beta", cy: "" },
  })
  const booking = createTestRoadmapItem("Online booking", {
    id: id("k7q2xwbn"),
    phase: { en: "Beta", cy: "Beta" },
  })
  /** `NEW_CLINIC` beside an edit to the phase of `booking`, which is found by its ID. */
  const clinicAndEdit = (newItem: NewItem = NEW_CLINIC): RoadmapChanges => ({
    ...NO_CHANGES,
    items: [
      { item: booking, position: 0, fields: { phase: change("Beta", "Live") } },
    ],
    newItems: [newItem],
  })
  return {
    live,
    draft: { ...live, published: false },
    other: createTestRoadmap("productb", "Product B", {
      itemsLocation: id("productb"),
    }),
    booking,
    bookingLive: { ...booking, phase: { en: "Live", cy: "Beta" } },
    clinicAndEdit,
  }
}

/**
 * Publishing a roadmap's new items (STY-045), as every `RoadmapRepository` does it:
 * called from `describeRoadmapRepositoryContract`. Each new item takes the repository's
 * own ID (`newItemId`), and Text reminders is in Next, so a new item in Next is last of
 * the roadmap in page order too.
 */
export function describeNewItems(setup: RoadmapRepositoryContractSetup): void {
  const { id } = setup.dataSource
  const { live, draft, other, booking, bookingLive, clinicAndEdit } = fixtures(
    setup.dataSource,
  )
  const reminders = createTestRoadmapItem("Text reminders", {
    id: id("m4t8vzcd"),
    placement: "next",
  })
  const items = { producta: [booking, reminders] }
  const roadmaps = [live, other]

  /** `NEW_CLINIC` under an ID `repository` gives, and the item a read then gives. */
  function newClinic(repository: RoadmapRepository) {
    const newItem = { ...NEW_CLINIC, id: repository.newItemId() }
    const read = createTestRoadmapItem("Choose a clinic closer to home", {
      id: newItem.id,
      placement: "next",
    })
    return { newItem, read }
  }

  describe("publishing a new item (STY-045)", () => {
    it("adds it after the roadmap's last item, with its ID, title and placement (S2, S5)", async () => {
      const repository = setup.withRoadmaps(roadmaps, items)
      const clinic = newClinic(repository)

      expect(
        settled(
          await repository.publishRoadmapChanges(
            "producta",
            addingItems(clinic.newItem),
          ),
        ),
      ).toEqual({ status: "published" })
      expect(await repository.listRoadmapItems("producta")).toStrictEqual([
        booking,
        reminders,
        clinic.read,
      ])
      expect(await repository.listRoadmaps()).toStrictEqual(roadmaps)
      expect(await repository.listRoadmapItems("productb")).toStrictEqual([])
    })

    it("writes every field it has as that field's edit is written, in English alone (S2)", async () => {
      const repository = setup.withRoadmaps(roadmaps, items)
      const newId = repository.newItemId()

      await repository.publishRoadmapChanges(
        "producta",
        addingItems({
          id: newId,
          values: {
            ...NEW_LETTERS.values,
            // As a ticked set is held: sorted, comma separated (ADR-014).
            organisationIds: organisationIdsValue([
              id("sbuhb"),
              id("national"),
            ]),
          },
        }),
      )

      const [first, second, letters] =
        await repository.listRoadmapItems("producta")
      expect([first, second]).toStrictEqual([booking, reminders])
      expect(letters && tagNames(letters)).toEqual(["Carers", "Patients"])
      expect(letters?.tags.every(({ cy }) => cy === "")).toBe(true)
      expect({ ...letters, tags: [] }).toStrictEqual(
        createTestRoadmapItem("Letters by email", {
          id: newId,
          description: { en: "Read your letters online.\nNo post.", cy: "" },
          expectedOutcome: { en: "Fewer lost letters", cy: "" },
          phase: { en: "Discovery", cy: "" },
          placement: "delivered-this-year",
          organisationIds: [id("national"), id("sbuhb")],
          details: {
            en: [
              { text: "Appointment letters", level: 0 },
              { text: "Outpatients", level: 1 },
              { text: "Adult clinics first", level: 2 },
            ],
            cy: [],
          },
        }),
      )
    })

    it("adds several in the order they were added, in the one write with the roadmap's other changes (S2)", async () => {
      const repository = setup.withRoadmaps(roadmaps, items)
      const clinic = newClinic(repository)
      const second = {
        id: repository.newItemId(),
        values: { ...NEW_CLINIC.values, title: "Second clinic" },
      }

      const outcome = await repository.publishRoadmapChanges("producta", {
        ...clinicAndEdit(),
        roadmap: { statusLabel: change("Beta", "Live") },
        newItems: [second, clinic.newItem],
      })

      expect(settled(outcome)).toEqual({ status: "published" })
      expect(await repository.listRoadmaps()).toStrictEqual([
        { ...live, statusLabel: { en: "Live", cy: "" } },
        other,
      ])
      expect(await repository.listRoadmapItems("producta")).toStrictEqual([
        bookingLive,
        reminders,
        {
          ...clinic.read,
          id: second.id,
          title: { en: "Second clinic", cy: "" },
        },
        clinic.read,
      ])
    })

    it("starts a roadmap that has no items", async () => {
      const repository = setup.withRoadmaps(roadmaps)
      const clinic = newClinic(repository)

      await repository.publishRoadmapChanges(
        "producta",
        addingItems(clinic.newItem),
      )

      expect(await repository.listRoadmapItems("producta")).toStrictEqual([
        clinic.read,
      ])
    })

    it("publishes nothing, the new item neither, when a co-lead changed a field edited with it (S3)", async () => {
      const theirs = { ...booking, phase: { en: "Alpha", cy: "Beta" } }
      const repository = setup.withRoadmaps(roadmaps, {
        producta: [theirs, reminders],
      })

      const outcome = await repository.publishRoadmapChanges(
        "producta",
        clinicAndEdit(newClinic(repository).newItem),
      )

      expect(outcome).toMatchObject({
        status: "refused",
        conflicts: [{ subject: "item", field: "phase", current: "Alpha" }],
        missingItems: [],
      })
      expect(await repository.listRoadmapItems("producta")).toStrictEqual([
        theirs,
        reminders,
      ])
    })

    it("publishes nothing, the new item neither, when an item edited with it is gone (S3)", async () => {
      const repository = setup.withRoadmaps(roadmaps, {
        producta: [reminders],
      })
      const changes = clinicAndEdit(newClinic(repository).newItem)

      const outcome = await repository.publishRoadmapChanges(
        "producta",
        changes,
      )

      expect(outcome).toEqual({
        status: "refused",
        conflicts: [],
        missingItems: changes.items,
      })
      expect(await repository.listRoadmapItems("producta")).toStrictEqual([
        reminders,
      ])
    })

    it("is added whatever a co-lead did to the roadmap's other items, even one with its title (S3)", async () => {
      const added = createTestRoadmapItem("Choose a clinic closer to home", {
        id: id("theirs23"),
      })
      const repository = setup.withRoadmaps(roadmaps, {
        producta: [added, bookingLive, reminders],
      })
      const clinic = newClinic(repository)

      const outcome = await repository.publishRoadmapChanges(
        "producta",
        clinicAndEdit(clinic.newItem),
      )

      expect(settled(outcome)).toEqual({ status: "published" })
      expect(await repository.listRoadmapItems("producta")).toStrictEqual([
        added,
        bookingLive,
        reminders,
        clinic.read,
      ])
    })

    it("fails as an edit does when the roadmap is no longer listed (S3)", async () => {
      const repository = setup.withRoadmaps(roadmaps, items)

      await expect(
        repository.publishRoadmapChanges(
          "unknown",
          addingItems(newClinic(repository).newItem),
        ),
      ).resolves.toEqual({ status: "roadmap-not-found" })
    })

    it("takes a new item the roadmap already holds as published, writing no second one (S4)", async () => {
      // An ID the data source makes, held before the publish that sends it.
      const clinic = newClinic(setup.withRoadmaps([]))
      const landed = { ...clinic.read, title: { en: "Renamed since", cy: "" } }
      const repository = setup.withRoadmaps(roadmaps, {
        producta: [booking, landed],
      })

      expect(
        settled(
          await repository.publishRoadmapChanges(
            "producta",
            addingItems(clinic.newItem),
          ),
        ),
      ).toEqual({ status: "published" })
      expect(await repository.listRoadmapItems("producta")).toStrictEqual([
        booking,
        landed,
      ])
    })

    it.each([
      ["a blank title", { title: " " }],
      ["no placement", { placement: "" }],
    ])(
      "rejects one with %s, which a screen never sends, writing nothing (S1)",
      async (_case, values) => {
        const repository = setup.withRoadmaps(roadmaps, items)
        const { newItem } = newClinic(repository)
        const invalid = { ...newItem, values: { ...newItem.values, ...values } }

        await expect(
          repository.publishRoadmapChanges("producta", addingItems(invalid)),
        ).rejects.toMatchObject({ kind: "unknown" })
        expect(await repository.listRoadmapItems("producta")).toStrictEqual(
          items.producta,
        )
      },
    )

    describe("with the roadmap published at once (“Save and publish”, STY-035)", () => {
      it("is written with the roadmap's published state, in one write", async () => {
        const repository = setup.withRoadmaps([draft, other], items)
        const clinic = newClinic(repository)

        await expect(
          repository.setRoadmapPublished(draft, {
            published: true,
            changes: addingItems(clinic.newItem),
          }),
        ).resolves.toEqual({ status: "set" })
        expect(await repository.listRoadmaps()).toStrictEqual(roadmaps)
        expect(await repository.listRoadmapItems("producta")).toStrictEqual([
          booking,
          reminders,
          clinic.read,
        ])
      })

      it("is still written when a co-lead already published the roadmap", async () => {
        const repository = setup.withRoadmaps(roadmaps, items)
        const clinic = newClinic(repository)

        await expect(
          repository.setRoadmapPublished(draft, {
            published: true,
            changes: addingItems(clinic.newItem),
          }),
        ).resolves.toEqual({ status: "set" })
        expect(await repository.listRoadmapItems("producta")).toStrictEqual([
          booking,
          reminders,
          clinic.read,
        ])
      })
    })
  })
}

/**
 * Publishing a roadmap's new items (STY-045) where a spreadsheet's rows decide it: a new
 * row after the roadmap's last, whatever its placement, an ID of the test's own, a tab
 * that can't be read, what would fail the public site's sync and answers lost to the
 * network. Called from `describeSpreadsheetRepositoryContract`.
 */
export function describeSpreadsheetNewItems(
  setup: SpreadsheetRepositoryContractSetup,
): void {
  const { live, draft, other, booking, bookingLive, clinicAndEdit } = fixtures(
    SPREADSHEET_DATA_SOURCE,
  )
  const reminders = createTestRoadmapItem("Text reminders", {
    id: "m4t8vzcd",
    placement: "later",
  })
  const items = { producta: [booking, reminders] }

  /** The item a read gives once `NEW_CLINIC` is published. */
  const clinicRead = createTestRoadmapItem("Choose a clinic closer to home", {
    id: "ckn7q2xw",
    placement: "next",
  })

  /** The item a read gives once `NEW_LETTERS` is published: tidied, in English alone. */
  const lettersRead = createTestRoadmapItem("Letters by email", {
    id: "fwd9s3hj",
    description: { en: "Read your letters online.\nNo post.", cy: "" },
    expectedOutcome: { en: "Fewer lost letters", cy: "" },
    phase: { en: "Discovery", cy: "" },
    placement: "delivered-this-year",
    tags: [
      { id: null, en: "Patients", cy: "" },
      { id: null, en: "Carers", cy: "" },
    ],
    organisationIds: ["national", "sbuhb"],
    details: {
      en: [
        { text: "Appointment letters", level: 0 },
        { text: "Outpatients", level: 1 },
        { text: "Adult clinics first", level: 2 },
      ],
      cy: [],
    },
  })

  describe("publishing a new item (STY-045)", () => {
    it("adds it after the roadmap's last item, with its ID, title and placement (S2, S5)", async () => {
      const repository = setup.withRoadmaps([live, other], items)

      await expect(
        repository.publishRoadmapChanges("producta", addingItems(NEW_CLINIC)),
      ).resolves.toEqual({ status: "published" })
      expect(await repository.listRoadmapItems("producta")).toStrictEqual([
        booking,
        reminders,
        clinicRead,
      ])
      expect(await repository.listRoadmaps()).toStrictEqual([live, other])
      expect(await repository.listRoadmapItems("productb")).toStrictEqual([])
    })

    it("writes every field it has as that field's edit is written, in English alone (S2)", async () => {
      const repository = setup.withRoadmaps([live, other], items)

      await repository.publishRoadmapChanges(
        "producta",
        addingItems(NEW_LETTERS),
      )

      expect(await repository.listRoadmapItems("producta")).toStrictEqual([
        booking,
        reminders,
        lettersRead,
      ])
    })

    it("adds several in the order they were added, in the one write with the roadmap's other changes (S2)", async () => {
      const repository = setup.withRoadmaps([live, other], items)

      const outcome = await repository.publishRoadmapChanges("producta", {
        ...clinicAndEdit(),
        roadmap: { statusLabel: change("Beta", "Live") },
        newItems: [NEW_LETTERS, NEW_CLINIC],
      })

      expect(outcome).toEqual({ status: "published" })
      expect(await repository.listRoadmaps()).toStrictEqual([
        { ...live, statusLabel: { en: "Live", cy: "" } },
        other,
      ])
      expect(await repository.listRoadmapItems("producta")).toStrictEqual([
        bookingLive,
        reminders,
        lettersRead,
        clinicRead,
      ])
    })

    it("is added whatever a co-lead did to the roadmap's other items, even one with its title (S3)", async () => {
      const added = createTestRoadmapItem("Choose a clinic closer to home", {
        id: "theirs23",
      })
      const repository = setup.withRoadmaps([live, other], {
        producta: [added, reminders, bookingLive],
      })

      const outcome = await repository.publishRoadmapChanges(
        "producta",
        clinicAndEdit(),
      )

      expect(outcome).toEqual({ status: "published" })
      expect(await repository.listRoadmapItems("producta")).toStrictEqual([
        added,
        reminders,
        bookingLive,
        clinicRead,
      ])
    })

    it("fails as an edit does when the roadmap is no longer listed, or its items can't be read (S3)", async () => {
      const repository = setup.withRoadmaps([live, other], items, {
        unreadableItems: ["productb"],
      })

      await expect(
        repository.publishRoadmapChanges("unknown", addingItems(NEW_CLINIC)),
      ).resolves.toEqual({ status: "roadmap-not-found" })
      await expect(
        repository.publishRoadmapChanges("productb", addingItems(NEW_CLINIC)),
      ).rejects.toMatchObject({ kind: "invalid-data", retryable: false })
    })

    describe("when the write's answer is lost (S4)", () => {
      it("is published when a re-read finds the new item and every other change", async () => {
        const repository = setup.withRoadmaps([live, other], items, {
          write: { lost: "applied" },
        })

        await expect(
          repository.publishRoadmapChanges("producta", clinicAndEdit()),
        ).resolves.toEqual({ status: "published" })
        expect(await repository.listRoadmapItems("producta")).toStrictEqual([
          bookingLive,
          reminders,
          clinicRead,
        ])
      })

      it("is published when a re-read finds a new item that was all there was to write", async () => {
        const repository = setup.withRoadmaps([live, other], items, {
          write: { lost: "applied" },
        })

        await expect(
          repository.publishRoadmapChanges("producta", addingItems(NEW_CLINIC)),
        ).resolves.toEqual({ status: "published" })
      })

      it.each([
        ["with an edit", clinicAndEdit()],
        ["alone", addingItems(NEW_CLINIC)],
      ])(
        "rejects with a network AppError when a re-read finds none of a new item %s",
        async (_case, changes) => {
          const repository = setup.withRoadmaps([live, other], items, {
            write: { lost: "not-applied" },
          })

          await expect(
            repository.publishRoadmapChanges("producta", changes),
          ).rejects.toMatchObject({ kind: "network" })
          expect(await repository.listRoadmapItems("producta")).toStrictEqual(
            items.producta,
          )
        },
      )

      it("is unconfirmed when a re-read finds the new item, but a co-lead's value where an edit was written", async () => {
        const repository = setup.withRoadmaps([live, other], items, {
          write: { lost: "partly-applied" },
        })

        await expect(
          repository.publishRoadmapChanges("producta", clinicAndEdit()),
        ).resolves.toEqual({ status: "unconfirmed" })
        expect(await repository.listRoadmapItems("producta")).toStrictEqual([
          { ...booking, phase: { en: CO_LEAD_VALUE, cy: "Beta" } },
          reminders,
          clinicRead,
        ])
      })

      it("is unconfirmed when the re-read fails", async () => {
        const repository = setup.withRoadmaps([live, other], items, {
          write: { lost: "reread-fails" },
        })

        await expect(
          repository.publishRoadmapChanges("producta", addingItems(NEW_CLINIC)),
        ).resolves.toEqual({ status: "unconfirmed" })
      })
    })

    describe("with the roadmap published at once (“Save and publish”, STY-035)", () => {
      it("is written with the roadmap's published state, in one write", async () => {
        const repository = setup.withRoadmaps([draft, other], items)

        await expect(
          repository.setRoadmapPublished(draft, {
            published: true,
            changes: addingItems(NEW_CLINIC),
          }),
        ).resolves.toEqual({ status: "set" })
        expect(await repository.listRoadmaps()).toStrictEqual([live, other])
        expect(await repository.listRoadmapItems("producta")).toStrictEqual([
          booking,
          reminders,
          clinicRead,
        ])
      })

      it("is still written when a co-lead already published the roadmap", async () => {
        const repository = setup.withRoadmaps([live, other], items)

        await expect(
          repository.setRoadmapPublished(draft, {
            published: true,
            changes: addingItems(NEW_CLINIC),
          }),
        ).resolves.toEqual({ status: "set" })
        expect(await repository.listRoadmapItems("producta")).toStrictEqual([
          booking,
          reminders,
          clinicRead,
        ])
      })

      it("publishes a roadmap whose items had nowhere to say their placement, which the new item adds", async () => {
        const repository = setup.withRoadmaps([draft, other], items, {
          syncFaults: { producta: ["no-horizon-column"] },
        })

        await expect(
          repository.setRoadmapPublished(draft, {
            published: true,
            changes: addingItems(NEW_CLINIC),
          }),
        ).resolves.toEqual({ status: "set" })
        expect(await repository.listRoadmaps()).toStrictEqual([live, other])
        expect(
          (await repository.listRoadmapItems("producta")).at(-1),
        ).toStrictEqual(clinicRead)
      })
    })
  })
}
