import { describe, expect, it } from "vitest"

import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"

import {
  leadsForRoadmap,
  locationsForPerson,
  reconcileLeads,
  roadmapsForPerson,
  type RoadmapAssignments,
  withLeadWrites,
} from "./roadmap-assignments"

const CARYS = { personId: "p-carys", displayName: "Carys Evans" }
const RHYS = { personId: "p-rhys", displayName: "Rhys Pritchard" }

// In API mode a roadmap's id is its slug and `itemsLocation` the API's id for it: the
// assignments name the roadmap by the latter.
const APP = createTestRoadmap("nhs-wales-app", "NHS Wales App", {
  itemsLocation: "uuid-app",
})
const RESULTS = createTestRoadmap("pathology-results", "Pathology results", {
  itemsLocation: "uuid-results",
})
const NOTES = createTestRoadmap("nursing-notes", "Nursing notes", {
  itemsLocation: "uuid-notes",
})

const DATA: RoadmapAssignments = {
  assignments: [
    { roadmapLocation: "uuid-app", ...CARYS },
    { roadmapLocation: "uuid-app", ...RHYS },
    { roadmapLocation: "uuid-results", ...RHYS },
    // A roadmap the tab hasn't listed.
    { roadmapLocation: "uuid-retired", ...CARYS },
  ],
  assignableMembers: [CARYS, RHYS],
}

describe("leadsForRoadmap (STY-180 S1)", () => {
  it("gives a roadmap's leads, matched by where the data source keeps it, in the answer's order", () => {
    expect(leadsForRoadmap(DATA, APP)).toEqual([CARYS, RHYS])
    expect(leadsForRoadmap(DATA, RESULTS)).toEqual([RHYS])
  })

  it("gives none for a roadmap no one leads", () => {
    expect(leadsForRoadmap(DATA, NOTES)).toEqual([])
  })

  it("never matches a roadmap by its id, which in API mode is its slug", () => {
    const sameSlug = createTestRoadmap("uuid-app", "Another tenant's", {
      itemsLocation: "uuid-other",
    })
    expect(leadsForRoadmap(DATA, sameSlug)).toEqual([])
  })
})

describe("reconcileLeads (STY-170 S4, D22)", () => {
  const LEAD = { personId: CARYS.personId, editsAny: false }
  const ADMIN = { personId: CARYS.personId, editsAny: true }

  it.each([
    ["names a reader who may edit the roadmap", [CARYS, RHYS], true],
    ["leaves out a reader who may only read it", [RHYS], false],
  ])("agrees when it %s", (_, leads, canEdit) => {
    expect(reconcileLeads(leads, canEdit, LEAD)).toEqual({
      leads,
      disagrees: false,
    })
  })

  it("disagrees when a roadmap the reader may edit leaves them out, naming the leads as read", () => {
    expect(reconcileLeads([RHYS], true, LEAD)).toEqual({
      leads: [RHYS],
      disagrees: true,
    })
  })

  it("disagrees when a roadmap the reader may only read names them, never naming them", () => {
    expect(reconcileLeads([CARYS, RHYS], false, LEAD)).toEqual({
      leads: [RHYS],
      disagrees: true,
    })
  })

  it("agrees for a reader who may edit every roadmap, named or not", () => {
    expect(reconcileLeads([RHYS], true, ADMIN)).toEqual({
      leads: [RHYS],
      disagrees: false,
    })
    expect(reconcileLeads([CARYS, RHYS], true, ADMIN)).toEqual({
      leads: [CARYS, RHYS],
      disagrees: false,
    })
  })
})

describe("locationsForPerson (STY-169 D3, D7)", () => {
  it("gives where each roadmap a person leads is kept, unlisted ones included", () => {
    expect([...locationsForPerson(DATA, CARYS.personId)].sort()).toEqual([
      "uuid-app",
      "uuid-retired",
    ])
    expect(locationsForPerson(DATA, "p-nobody").size).toBe(0)
  })
})

describe("roadmapsForPerson (STY-169's join)", () => {
  it("gives the listed roadmaps a person leads, in the list's order", () => {
    expect(
      roadmapsForPerson(DATA, [RESULTS, NOTES, APP], RHYS.personId),
    ).toEqual([RESULTS, APP])
  })

  it("leaves out an assignment to a roadmap not listed", () => {
    expect(roadmapsForPerson(DATA, [APP, NOTES], CARYS.personId)).toEqual([APP])
  })

  it("gives none for a person who leads nothing", () => {
    expect(roadmapsForPerson(DATA, [APP, RESULTS], "p-nobody")).toEqual([])
  })
})

describe("withLeadWrites (STY-169 D7)", () => {
  it("adds the confirmed assignments and ends the confirmed unassignments, leaving others' alone", () => {
    const written = withLeadWrites(DATA, RHYS, [NOTES, APP], [RESULTS])
    expect(written.assignments).toEqual([
      { roadmapLocation: "uuid-app", ...CARYS },
      { roadmapLocation: "uuid-app", ...RHYS },
      { roadmapLocation: "uuid-retired", ...CARYS },
      { roadmapLocation: "uuid-notes", ...RHYS },
    ])
    expect(written.assignableMembers).toBe(DATA.assignableMembers)
  })

  it("gives the same assignments when nothing was written", () => {
    expect(withLeadWrites(DATA, CARYS, [], []).assignments).toEqual(
      DATA.assignments,
    )
  })
})
