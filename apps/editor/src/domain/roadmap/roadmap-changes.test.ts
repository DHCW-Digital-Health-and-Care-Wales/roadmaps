import { describe, expect, it } from "vitest"

import {
  collapseTagName,
  holdsTags,
  itemValue,
  markedUpdated,
  NO_CHANGES,
  pendingTagKey,
  type RoadmapChanges,
  tagsOf,
  tagsValue,
} from "./roadmap-changes"
import { createTestRoadmapItem } from "./testing/test-roadmap-item"

describe("markedUpdated", () => {
  const vision: RoadmapChanges = {
    ...NO_CHANGES,
    roadmap: { vision: { base: "", value: "Clear" } },
  }

  it("sets Last updated to today over whatever it holds, beside the other changes (STY-036 S6)", () => {
    expect(markedUpdated(vision, "2026-11-13")).toEqual({
      ...NO_CHANGES,
      roadmap: {
        vision: { base: "", value: "Clear" },
        lastUpdated: { base: "", value: "2026-11-13", overwrite: true },
      },
    })
  })

  it("leaves a pending date to be published instead (STY-036 S7)", () => {
    const dated: RoadmapChanges = {
      ...NO_CHANGES,
      roadmap: { lastUpdated: { base: "", value: "2026-11-10" } },
    }

    expect(markedUpdated(dated, "2026-11-13")).toBe(dated)
  })
})

describe("an item's tags as one field value (STY-037)", () => {
  it("is its English tags in order, separated by a comma and a space, or nothing (S12)", () => {
    const item = createTestRoadmapItem("Online booking", {
      tags: [
        { id: null, en: "Patients", cy: "" },
        { id: null, en: "Video appointments", cy: "" },
      ],
    })

    expect(itemValue(item, "tags")).toBe("Patients, Video appointments")
    expect(itemValue(createTestRoadmapItem("Bare"), "tags")).toBe("")
  })

  it("reads back as the tags it was made from, in order", () => {
    expect(tagsOf(tagsValue(["Patients", "Carers"]))).toEqual([
      "Patients",
      "Carers",
    ])
    expect(tagsOf("")).toEqual([])
  })

  it("holds each tag trimmed, none blank or repeated exactly, as a read gives them (S7)", () => {
    expect(tagsOf(" Carers ,, Clinic staff\nCarers, carers ")).toEqual([
      "Carers",
      "Clinic staff",
      "carers",
    ])
    expect(tagsValue([" Carers ", "", "Carers"])).toBe("Carers")
  })
})

describe("whether an item's tags hold a pending value (STY-155, STY-149)", () => {
  const PATIENTS = "0190f1c2-0000-7000-8000-000000000001"
  const CARERS = "0190f1c2-0000-7000-8000-000000000003"
  /** An item read with `tags`, each known by its ID when `ids`. */
  const read = (ids: boolean, ...tags: string[]) =>
    createTestRoadmapItem("Online booking", {
      tags: tags.map((en, index) => ({
        id: ids ? ([PATIENTS, CARERS][index] ?? null) : null,
        en,
        cy: "",
      })),
    })

  it.each([
    ["known by IDs, the same", read(true, "Patients", "Carers"), true],
    ["known by IDs, in another order", read(true, "Carers", "Patients"), true],
    ["known by IDs, in another case", read(true, "patients", "Carers"), true],
    ["known by IDs, only in part", read(true, "Patients"), false],
    ["read by name, the same", read(false, "Patients", "Carers"), true],
    [
      "read by name, in another order",
      read(false, "Carers", "Patients"),
      false,
    ],
    ["read by name, in another case", read(false, "patients", "Carers"), false],
    ["none", read(true), false],
  ])("holds them, or not, when its tags are %s", (_name, item, holds) => {
    expect(holdsTags(item, "Patients, Carers")).toBe(holds)
  })

  it("holds a tag typed twice in two cases as the one tag the API keeps", () => {
    expect(
      holdsTags(read(true, "Patients", "Carers"), "Patients, Carers, carers"),
    ).toBe(true)
  })
})

describe("scratch tag name normalisation (STY-225 S1, STY-186 D9–D10)", () => {
  it("collapses runs of white space and trims ends", () => {
    expect(collapseTagName("  Wheelchair\t  users \r\n")).toBe(
      "Wheelchair users",
    )
    expect(collapseTagName("Gofalwyr   Cymru")).toBe("Gofalwyr Cymru")
  })

  it("keys scratch tags by lower-cased, whitespace-collapsed English name", () => {
    expect(pendingTagKey("  Home   Visits  ")).toBe("home visits")
    expect(pendingTagKey("HOME visits")).toBe(pendingTagKey("home  visits"))
    expect(pendingTagKey("  Cymraeg Ŵ  ")).toBe("cymraeg ŵ")
  })
})
