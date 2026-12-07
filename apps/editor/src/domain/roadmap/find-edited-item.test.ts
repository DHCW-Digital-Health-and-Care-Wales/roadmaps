import { describe, expect, it } from "vitest"

import { changedFields } from "./find-edited-item"
import type { RoadmapTag } from "./roadmap-item"
import { createTestRoadmapItem } from "./testing/test-roadmap-item"

const PATIENTS = "0190f1c2-0000-7000-8000-000000000001"
const CARERS = "0190f1c2-0000-7000-8000-000000000002"
const STAFF = "0190f1c2-0000-7000-8000-000000000003"

const patients: RoadmapTag = { id: PATIENTS, en: "Patients", cy: "" }
const carers: RoadmapTag = { id: CARERS, en: "Carers", cy: "" }

/** The tags read without IDs, as a spreadsheet holds them. */
const unnamed = (tags: readonly RoadmapTag[]) =>
  tags.map((tag) => ({ ...tag, id: null }))

const withTags = (tags: readonly RoadmapTag[]) =>
  createTestRoadmapItem("Online booking", { id: "item-1", tags: [...tags] })

describe("changedFields of tags (STY-155 S1)", () => {
  it.each([
    [
      "the same IDs in another order",
      [patients, carers],
      [carers, patients],
      [],
    ],
    [
      "the same IDs, one renamed in the tenant's list",
      [patients, carers],
      [{ ...patients, en: "Patients and the public" }, carers],
      [],
    ],
    [
      "another set of IDs",
      [patients, carers],
      [patients, { id: STAFF, en: "Staff", cy: "" }],
      ["tags"],
    ],
    [
      "tags without IDs in another order, as a spreadsheet's",
      unnamed([patients, carers]),
      unnamed([carers, patients]),
      ["tags"],
    ],
    [
      "a tag without an ID among them, in another order",
      [patients, { ...carers, id: null }],
      [{ ...carers, id: null }, patients],
      ["tags"],
    ],
  ] as const)("%s", (_case, loaded, current, expected) => {
    expect(changedFields(withTags(loaded), withTags(current))).toEqual(expected)
  })
})
