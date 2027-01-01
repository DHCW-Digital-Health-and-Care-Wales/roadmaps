import { describe, expect, it } from "vitest"

import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"

import { groupRoadmaps } from "../group-roadmaps"
import { searchKey } from "../searchable-text"
import { narrowGroups, narrowToRoadmaps } from "./narrow-roadmaps"

const single = { en: "Single Record", cy: "Cofnod Sengl" }
const citizen = { en: "Citizen Services", cy: "Gwasanaethau Dinasyddion" }
const GROUPS = groupRoadmaps(
  [
    createTestRoadmap("ffon", "Ffôn Iechyd helpline", { family: citizen }),
    createTestRoadmap("online", "Prescriptions online", { family: citizen }),
    createTestRoadmap("viewer", "Care record viewer", { family: single }),
    createTestRoadmap("plans", "Shared care plans", {
      family: single,
      title: { en: "Shared care plans", cy: "Cynlluniau gofal a rennir" },
    }),
    createTestRoadmap("carers", "Carers' register"),
  ],
  "en",
)

/** The ids each narrowed group keeps, by group key. */
function found(key: string) {
  return narrowGroups(GROUPS, searchKey(key)).map((group) => [
    group.key,
    group.roadmaps.map((roadmap) => roadmap.id),
  ])
}

describe("narrowGroups", () => {
  it("keeps every group for a blank search", () => {
    expect(narrowGroups(GROUPS, "")).toBe(GROUPS)
  })

  it("keeps only the roadmaps found, without case or accents, in their groups' order, leaving out a group with none (S1, S2)", () => {
    expect(found("ffon")).toEqual([["citizenservices", ["ffon"]]])
    expect(found("CARE")).toEqual([
      ["singlerecord", ["viewer", "plans"]],
      ["", ["carers"]],
    ])
  })

  it("finds every roadmap of a family by its name (S3, D2)", () => {
    expect(found("single")).toEqual([["singlerecord", ["viewer", "plans"]]])
  })

  it("never finds the roadmaps with no family by that group's name", () => {
    expect(found("family")).toEqual([])
  })

  it("finds a title or a family by its Welsh as by its English (STY-317 S1)", () => {
    expect(found("GOFAL")).toEqual([["singlerecord", ["plans"]]])
    expect(found("sengl")).toEqual([["singlerecord", ["viewer", "plans"]]])
  })

  it("finds nothing for text no roadmap holds (S4)", () => {
    expect(found("xyz")).toEqual([])
  })
})

describe("narrowToRoadmaps", () => {
  it("keeps only the roadmaps named, in their groups' order, leaving out a group with none (STY-063 S1)", () => {
    expect(
      narrowToRoadmaps(GROUPS, new Set(["plans", "carers", "online"])).map(
        (group) => [group.key, group.roadmaps.map((roadmap) => roadmap.id)],
      ),
    ).toEqual([
      ["citizenservices", ["online"]],
      ["singlerecord", ["plans"]],
      ["", ["carers"]],
    ])
  })

  it("keeps nothing for no roadmap", () => {
    expect(narrowToRoadmaps(GROUPS, new Set())).toEqual([])
  })
})
