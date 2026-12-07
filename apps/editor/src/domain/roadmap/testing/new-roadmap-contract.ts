import { describe, expect, it } from "vitest"

import type { NewRoadmapInput } from "../new-roadmap"
import type { Roadmap } from "../roadmap"
import {
  type ContractDataSource,
  SPREADSHEET_DATA_SOURCE,
} from "./contract-data-source"
import type { RoadmapRepositoryContractSetup } from "./roadmap-repository-contract"
import type { SpreadsheetRepositoryContractSetup } from "./spreadsheet-repository-contract"
import { createTestRoadmap } from "./test-roadmap"

const medicines = {
  en: "Medicines & Diagnostics",
  cy: "Meddyginiaethau a Diagnosteg",
}
const community = {
  en: "GP & Community Services",
  cy: "Meddygon Teulu a Gwasanaethau Cymunedol",
}

/**
 * A published roadmap in a family and a category, and one that is not published, held
 * by `id`, and the input of a roadmap to add.
 */
function fixtures({ id }: ContractDataSource) {
  const outpatients = createTestRoadmap("outpatients", "Outpatients roadmap", {
    itemsLocation: id("outpatients"),
    family: medicines,
    familyId: id("vdkxj63m"),
    colour: "#006747",
    category: community,
    categoryId: id("khzpchkh"),
  })
  const draft = createTestRoadmap("pharmacy", "Pharmacy roadmap", {
    itemsLocation: id("pharmacy"),
    published: false,
  })
  return {
    roadmaps: [outpatients, draft],
    input: (overrides: Partial<NewRoadmapInput> = {}): NewRoadmapInput => ({
      title: "Community Nursing roadmap",
      shortName: "Community Nursing",
      familyId: null,
      categoryId: id("khzpchkh"),
      productLead: "Sam Evans",
      ...overrides,
    }),
  }
}

/** The roadmap `input()` adds, as the list then gives it, its items kept at `itemsLocation`. */
function communityNursing(
  { id }: ContractDataSource,
  itemsLocation: string,
): Roadmap {
  return createTestRoadmap("community-nursing", "Community Nursing roadmap", {
    itemsLocation,
    published: false,
    category: community,
    categoryId: id("khzpchkh"),
    productLead: "Sam Evans",
  })
}

/** The roadmaps by id: where a new one is listed is a data source's own. */
const byId = (roadmaps: readonly Roadmap[]) =>
  [...roadmaps].sort((a, b) => (a.id < b.id ? -1 : 1))

/** Where a new roadmap's items are kept is the data source's own. */
const ANY_LOCATION = expect.any(String) as unknown as string

/**
 * Adding a roadmap (STY-040), as every `RoadmapRepository` does it: called from
 * `describeRoadmapRepositoryContract`.
 */
export function describeNewRoadmap(
  setup: RoadmapRepositoryContractSetup,
): void {
  const { id } = setup.dataSource
  const { roadmaps, input } = fixtures(setup.dataSource)
  const added = communityNursing(setup.dataSource, ANY_LOCATION)

  describe("adding a roadmap (STY-040)", () => {
    it("adds it, not published, with no items (S2, S8)", async () => {
      const repository = setup.withRoadmaps(roadmaps)

      await expect(repository.addRoadmap(input())).resolves.toStrictEqual({
        status: "added",
        roadmap: added,
      })
      expect(byId(await repository.listRoadmaps())).toStrictEqual(
        byId([...roadmaps, added]),
      )
      expect(
        await repository.listRoadmapItems("community-nursing"),
      ).toStrictEqual([])
    })

    it("copies a chosen family, and trims what was typed (S2)", async () => {
      const repository = setup.withRoadmaps(roadmaps)
      const mon = createTestRoadmap("mon-2027", "Môn roadmap", {
        itemsLocation: ANY_LOCATION,
        published: false,
        family: medicines,
        familyId: id("vdkxj63m"),
        colour: "#006747",
      })

      await expect(
        repository.addRoadmap({
          title: "  Môn roadmap ",
          shortName: " Môn 2027  ",
          familyId: id("vdkxj63m"),
          categoryId: null,
          productLead: "   ",
        }),
      ).resolves.toStrictEqual({ status: "added", roadmap: mon })
      expect(byId(await repository.listRoadmaps())).toStrictEqual(
        byId([...roadmaps, mon]),
      )
    })

    it("allows another roadmap's title (S3)", async () => {
      const repository = setup.withRoadmaps(roadmaps)

      await expect(
        repository.addRoadmap(
          input({
            title: "Outpatients roadmap",
            shortName: "Outpatients new",
          }),
        ),
      ).resolves.toMatchObject({ status: "added" })
      expect(
        byId(await repository.listRoadmaps()).map(({ id, title }) => [
          id,
          title.en,
        ]),
      ).toEqual([
        ["outpatients", "Outpatients roadmap"],
        ["outpatients-new", "Outpatients roadmap"],
        ["pharmacy", "Pharmacy roadmap"],
      ])
    })

    it.each([
      ["a published roadmap's address", "Outpatients"],
      ["a roadmap's that is not published, in another letter case", "PHARMACY"],
    ])(
      "writes nothing for a short name in use: %s (S4)",
      async (_, shortName) => {
        const repository = setup.withRoadmaps(roadmaps)

        await expect(
          repository.addRoadmap(input({ shortName })),
        ).resolves.toEqual({ status: "short-name-taken" })
        expect(await repository.listRoadmaps()).toStrictEqual(roadmaps)
      },
    )

    it.each([
      [{ familyId: id("gone1234") }, ["familyId"]],
      [{ categoryId: id("gone1234") }, ["categoryId"]],
    ] as const)(
      "writes nothing for a family or category no longer listed: %j (S5)",
      async (chosen, fields) => {
        const repository = setup.withRoadmaps(roadmaps)

        await expect(repository.addRoadmap(input(chosen))).resolves.toEqual({
          status: "choice-not-listed",
          fields,
        })
        expect(await repository.listRoadmaps()).toStrictEqual(roadmaps)
      },
    )

    it("rejects with a forbidden AppError when the write is refused, writing nothing (S7)", async () => {
      const repository = setup.withRoadmaps(
        roadmaps,
        {},
        { write: { fails: "forbidden" } },
      )

      await expect(repository.addRoadmap(input())).rejects.toMatchObject({
        kind: "forbidden",
      })
      expect(await repository.listRoadmaps()).toStrictEqual(roadmaps)
    })

    it("rejects with the abort reason when the signal is already aborted (S7)", async () => {
      const repository = setup.withRoadmaps(roadmaps)
      const reason = new DOMException("Cancelled by test", "AbortError")

      await expect(
        repository.addRoadmap(input(), { signal: AbortSignal.abort(reason) }),
      ).rejects.toBe(reason)
      expect(await repository.listRoadmaps()).toStrictEqual(roadmaps)
    })
  })
}

/**
 * Adding a roadmap (STY-040) where a spreadsheet decides it: a new row at the end of the
 * index, its items kept under its short name, names kept for something else, missing
 * lists, nothing to start a roadmap from and answers lost to the network. Called from
 * `describeSpreadsheetRepositoryContract`.
 */
export function describeSpreadsheetNewRoadmap(
  setup: SpreadsheetRepositoryContractSetup,
): void {
  const { input } = fixtures(SPREADSHEET_DATA_SOURCE)
  /** A published roadmap in a family and a category, and one that is not published. */
  const outpatients = createTestRoadmap(
    "outpatient-booking",
    "Outpatient Booking roadmap",
    {
      family: medicines,
      familyId: "vdkxj63m",
      colour: "#006747",
      category: community,
      categoryId: "khzpchkh",
    },
  )
  const draft = createTestRoadmap("pharmacy", "Pharmacy roadmap", {
    published: false,
  })
  const roadmaps = [outpatients, draft]
  const added = communityNursing(SPREADSHEET_DATA_SOURCE, "Community Nursing")

  describe("adding a roadmap (STY-040)", () => {
    it("adds it to the end of the list, not published, with no items (S2, S8)", async () => {
      const repository = setup.withRoadmaps(roadmaps)

      await expect(repository.addRoadmap(input())).resolves.toStrictEqual({
        status: "added",
        roadmap: added,
      })
      expect(await repository.listRoadmaps()).toStrictEqual([
        ...roadmaps,
        added,
      ])
      expect(
        await repository.listRoadmapItems("community-nursing"),
      ).toStrictEqual([])
    })

    it("copies a chosen family, and trims what was typed (S2)", async () => {
      const repository = setup.withRoadmaps(roadmaps)
      const mon = createTestRoadmap("mon-2027", "Môn roadmap", {
        itemsLocation: "Môn 2027",
        published: false,
        family: medicines,
        familyId: "vdkxj63m",
        colour: "#006747",
      })

      await expect(
        repository.addRoadmap({
          title: "  Môn roadmap ",
          shortName: " Môn 2027  ",
          familyId: "vdkxj63m",
          categoryId: null,
          productLead: "   ",
        }),
      ).resolves.toStrictEqual({ status: "added", roadmap: mon })
      expect(await repository.listRoadmaps()).toStrictEqual([...roadmaps, mon])
    })

    it("allows another roadmap's title (S3)", async () => {
      const repository = setup.withRoadmaps(roadmaps)

      await expect(
        repository.addRoadmap(
          input({
            title: "Outpatient Booking roadmap",
            shortName: "Outpatient Booking new",
          }),
        ),
      ).resolves.toMatchObject({ status: "added" })
      expect(
        (await repository.listRoadmaps()).map(({ id, title }) => [
          id,
          title.en,
        ]),
      ).toEqual([
        ["outpatient-booking", "Outpatient Booking roadmap"],
        ["pharmacy", "Pharmacy roadmap"],
        ["outpatient-booking-new", "Outpatient Booking roadmap"],
      ])
    })

    it.each([
      ["a published roadmap's address", "Outpatient Booking"],
      ["a roadmap's that is not published, in another letter case", "PHARMACY"],
    ])(
      "writes nothing for a short name in use: %s (S4)",
      async (_, shortName) => {
        const repository = setup.withRoadmaps(roadmaps)

        await expect(
          repository.addRoadmap(input({ shortName })),
        ).resolves.toEqual({ status: "short-name-taken" })
        expect(await repository.listRoadmaps()).toStrictEqual(roadmaps)
      },
    )

    it('writes nothing for a family or category no longer listed: {"familyId":"vdkxj63m"} (S5)', async () => {
      const repository = setup.withRoadmaps(
        roadmaps,
        {},
        { families: null, categories: null },
      )
      const before = await repository.listRoadmaps()

      await expect(
        repository.addRoadmap(input({ familyId: "vdkxj63m" })),
      ).resolves.toEqual({
        status: "choice-not-listed",
        fields: ["familyId", "categoryId"],
      })
      expect(await repository.listRoadmaps()).toStrictEqual(before)
    })

    it("writes nothing for a name the data source keeps something else under, in any letter case (S4)", async () => {
      const repository = setup.withRoadmaps(
        roadmaps,
        {},
        { otherNames: ["Old notes"] },
      )

      await expect(
        repository.addRoadmap(input({ shortName: "old notes" })),
      ).resolves.toEqual({ status: "short-name-taken" })
      expect(await repository.listRoadmaps()).toStrictEqual(roadmaps)
    })

    it("rejects with invalid-data, writing nothing, with nothing usable to start a roadmap from (S6)", async () => {
      const repository = setup.withRoadmaps(
        roadmaps,
        {},
        { noStartingPoint: true },
      )

      await expect(repository.addRoadmap(input())).rejects.toMatchObject({
        kind: "invalid-data",
      })
      expect(await repository.listRoadmaps()).toStrictEqual(roadmaps)
    })

    it("adds a roadmap whose answer is lost when a re-read finds this write (S7)", async () => {
      const repository = setup.withRoadmaps(
        roadmaps,
        {},
        { write: { lost: "applied" } },
      )

      await expect(repository.addRoadmap(input())).resolves.toStrictEqual({
        status: "added",
        roadmap: added,
      })
      expect(await repository.listRoadmaps()).toStrictEqual([
        ...roadmaps,
        added,
      ])
    })

    it("rejects an add whose answer is lost with a network AppError when a re-read finds nothing (S7)", async () => {
      const repository = setup.withRoadmaps(
        roadmaps,
        {},
        { write: { lost: "not-applied" } },
      )

      await expect(repository.addRoadmap(input())).rejects.toMatchObject({
        kind: "network",
      })
      expect(await repository.listRoadmaps()).toStrictEqual(roadmaps)
    })

    it("says the roadmap may have been added when the re-read fails too (S7)", async () => {
      const repository = setup.withRoadmaps(
        roadmaps,
        {},
        { write: { lost: "reread-fails" } },
      )

      await expect(repository.addRoadmap(input())).resolves.toEqual({
        status: "unconfirmed",
      })
    })
  })
}
