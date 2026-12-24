import { describe, expect, it } from "vitest"

import { localise } from "@/domain/roadmap/localised-text"
import type { Organisation } from "@/domain/roadmap/organisation"
import { TEST_ORGANISATIONS } from "@/domain/roadmap/testing/test-organisations"

import { shortNamesOf, sortOrganisations } from "./sort-organisations"

const organisation = (id: string, en: string, cy = ""): Organisation => ({
  id,
  abbreviation: null,
  shortName: { en, cy },
  name: { en, cy },
  national: false,
  retiredAt: null,
})

const shortName = ({ shortName }: Organisation) => shortName.en

describe("sortOrganisations", () => {
  it("puts the national organisation first, then sorts by the label shown", () => {
    const sorted = sortOrganisations(TEST_ORGANISATIONS, shortName, "en")

    expect(sorted.map(shortName)).toEqual([
      "All Wales",
      "Betsi Cadwaladr",
      "Cardiff and Vale",
      "HEIW",
      "Hywel Dda",
      "Public Health Wales",
      "Swansea Bay",
    ])
  })

  it("gives the same order whatever order the repository served", () => {
    const reversed = [...TEST_ORGANISATIONS].reverse()

    expect(sortOrganisations(reversed, shortName, "en")).toEqual(
      sortOrganisations(TEST_ORGANISATIONS, shortName, "en"),
    )
  })

  it("keeps a national organisation first, whatever its label sorts as", () => {
    const national = { ...organisation("wales", "Zzz"), national: true }

    const sorted = sortOrganisations(
      [organisation("a", "Aaa"), national],
      shortName,
      "en",
    )

    expect(sorted.map(({ id }) => id)).toEqual(["wales", "a"])
  })

  it("sorts as the interface's language does: Welsh counts ch, dd and ll as letters", () => {
    const organisations = [
      organisation("d", "Dyfed"),
      organisation("c", "Cymru"),
      organisation("ch", "Chwarae"),
    ]

    const labels = (language: "en" | "cy") =>
      sortOrganisations(organisations, shortName, language).map(shortName)

    expect(labels("en")).toEqual(["Chwarae", "Cymru", "Dyfed"])
    expect(labels("cy")).toEqual(["Cymru", "Chwarae", "Dyfed"])
  })

  it("sorts organisations with the same label by ID", () => {
    const shared = ["b", "c", "a"].map((id) => organisation(id, "Mid Wales"))

    expect(
      sortOrganisations(shared, shortName, "en").map(({ id }) => id),
    ).toEqual(["a", "b", "c"])
  })

  it("does not change the list it is given", () => {
    const organisations = [...TEST_ORGANISATIONS]

    sortOrganisations(organisations, shortName, "en")

    expect(organisations).toEqual(TEST_ORGANISATIONS)
  })
})

describe("shortNamesOf", () => {
  it("names the listed organisations among `ids` by short name, sorted, and leaves out the rest", () => {
    expect(
      shortNamesOf(TEST_ORGANISATIONS, ["sbuhb", "gone", "national"], "en"),
    ).toEqual([
      { en: "All Wales", cy: "Cymru gyfan" },
      { en: "Swansea Bay", cy: "Bae Abertawe" },
    ])
    expect(shortNamesOf(undefined, ["sbuhb"], "en")).toEqual([])
  })

  it("sorts by the short name shown: the Welsh one, or the English where there is none (STY-272)", () => {
    const organisations = [
      organisation("vale", "Cardiff and Vale", "Caerdydd a’r Fro"),
      organisation("swansea", "Swansea Bay", "Bae Abertawe"),
      organisation("board", "Board"),
    ]
    const names = (language: "en" | "cy") =>
      shortNamesOf(organisations, ["vale", "swansea", "board"], language).map(
        (name) => localise(name, language),
      )

    expect(names("en")).toEqual(["Board", "Cardiff and Vale", "Swansea Bay"])
    expect(names("cy")).toEqual(["Bae Abertawe", "Board", "Caerdydd a’r Fro"])
  })
})
