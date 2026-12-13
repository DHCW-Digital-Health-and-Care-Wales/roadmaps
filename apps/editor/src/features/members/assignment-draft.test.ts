import { describe, expect, it } from "vitest"

import type { RoadmapAssignments } from "@/domain/assignments/roadmap-assignments"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"

import {
  activeAssignmentCount,
  assignedLocations,
  assignmentChanges,
  isSelected,
  leftWithoutLeads,
  roadmapAccess,
  selectedCount,
  toggleRoadmap,
  type AssignmentToggles,
} from "./assignment-draft"
import { createTestMember, ROLES_READ } from "./testing/test-members"

// The draft `Manage member` keeps of a member's assignments (STY-169 D7, D10): what the
// Admin chose, as intent over what the API last said, so a read in between never turns
// an untouched roadmap into a write.

const NIA = createTestMember("Nia Williams")
const CARYS = createTestMember("Carys Evans")
const lead = ({ personId, displayName }: typeof NIA) => ({
  personId,
  displayName,
})

// The assignments name a roadmap by `itemsLocation`, never by its id (a slug).
const APP = createTestRoadmap("app", "NHS Wales App", {
  itemsLocation: "u-app",
})
const RECORD = createTestRoadmap("record", "Shared care record", {
  itemsLocation: "u-record",
})
const ADVICE = createTestRoadmap("advice", "Ädvice line", {
  itemsLocation: "u-advice",
})
const ROADMAPS = [APP, RECORD, ADVICE]

/** Nia leads the app and the record; Carys co-leads the app. */
const DATA: RoadmapAssignments = {
  assignments: [
    { roadmapLocation: "u-app", ...lead(CARYS) },
    { roadmapLocation: "u-app", ...lead(NIA) },
    { roadmapLocation: "u-record", ...lead(NIA) },
    // A roadmap the tab hasn't listed.
    { roadmapLocation: "u-retired", ...lead(NIA) },
  ],
  assignableMembers: [lead(CARYS), lead(NIA)],
}
const BASELINE = assignedLocations(DATA, NIA.personId)
const NONE: AssignmentToggles = new Map()

describe("assignedLocations", () => {
  it("gives where each roadmap a member leads is kept, unlisted ones included", () => {
    expect([...BASELINE].sort()).toEqual(["u-app", "u-record", "u-retired"])
  })

  it("gives none before the assignments are read", () => {
    expect(assignedLocations(undefined, NIA.personId).size).toBe(0)
  })
})

describe("toggleRoadmap and isSelected", () => {
  it("shows what the API says until the Admin changes it", () => {
    expect(isSelected(BASELINE, NONE, APP)).toBe(true)
    expect(isSelected(BASELINE, NONE, ADVICE)).toBe(false)
  })

  it("keeps a change as intent, and forgets one put back as it was", () => {
    const unticked = toggleRoadmap(NONE, BASELINE, APP, false)
    expect(isSelected(BASELINE, unticked, APP)).toBe(false)
    expect(unticked.size).toBe(1)

    const back = toggleRoadmap(unticked, BASELINE, APP, true)
    expect(isSelected(BASELINE, back, APP)).toBe(true)
    expect(back.size).toBe(0)
  })

  it("never changes the toggles it was given", () => {
    toggleRoadmap(NONE, BASELINE, ADVICE, true)
    expect(NONE.size).toBe(0)
  })
})

describe("assignmentChanges", () => {
  it("gives the roadmaps to assign and to unassign, each in title order", () => {
    let toggles = toggleRoadmap(NONE, BASELINE, RECORD, false)
    toggles = toggleRoadmap(toggles, BASELINE, APP, false)
    toggles = toggleRoadmap(toggles, BASELINE, ADVICE, true)

    expect(assignmentChanges(BASELINE, toggles, ROADMAPS, "en")).toEqual({
      assign: [ADVICE],
      unassign: [APP, RECORD],
    })
  })

  it("gives nothing for a roadmap whose new baseline already matches the intent, so a retry sends only what is left (D7)", () => {
    const toggles = toggleRoadmap(NONE, BASELINE, ADVICE, true)
    const rebased = assignedLocations(
      {
        ...DATA,
        assignments: [
          ...DATA.assignments,
          { roadmapLocation: "u-advice", ...lead(NIA) },
        ],
      },
      NIA.personId,
    )

    expect(assignmentChanges(rebased, toggles, ROADMAPS, "en")).toEqual({
      assign: [],
      unassign: [],
    })
  })

  it("never unassigns a roadmap someone else assigned meanwhile that the Admin left alone (D7)", () => {
    const toggles = toggleRoadmap(NONE, BASELINE, RECORD, false)
    const concurrent = new Set([...BASELINE, "u-advice"])

    expect(assignmentChanges(concurrent, toggles, ROADMAPS, "en")).toEqual({
      assign: [],
      unassign: [RECORD],
    })
    expect(isSelected(concurrent, toggles, ADVICE)).toBe(true)
  })

  it("leaves out a roadmap no longer listed", () => {
    const toggles = toggleRoadmap(NONE, BASELINE, ADVICE, true)

    expect(assignmentChanges(BASELINE, toggles, [APP, RECORD], "en")).toEqual({
      assign: [],
      unassign: [],
    })
  })
})

describe("selectedCount", () => {
  it("counts the listed roadmaps shown ticked, hidden by a filter or not", () => {
    const toggles = toggleRoadmap(NONE, BASELINE, ADVICE, true)
    expect(selectedCount(BASELINE, NONE, ROADMAPS)).toBe(2)
    expect(selectedCount(BASELINE, toggles, ROADMAPS)).toBe(3)
  })
})

describe("activeAssignmentCount", () => {
  it("counts every active assignment the API lists, unlisted roadmaps included (D3)", () => {
    expect(activeAssignmentCount(DATA, NIA.personId)).toBe(3)
    expect(activeAssignmentCount(DATA, CARYS.personId)).toBe(1)
  })
})

describe("leftWithoutLeads", () => {
  it("gives the unassigned roadmaps no other lead would be left on (D6)", () => {
    expect(leftWithoutLeads(DATA, [APP, RECORD], NIA.personId)).toEqual([
      RECORD,
    ])
  })
})

describe("roadmapAccess (D10)", () => {
  const assignable = [lead(NIA)]

  it("offers the checklist for a role that may edit assigned roadmaps", () => {
    expect(
      roadmapAccess({
        role: ROLES_READ.productLead,
        member: NIA,
        assignable,
        self: false,
      }),
    ).toBe("checklist")
  })

  it("explains, without a checklist, a role that edits every roadmap or none", () => {
    expect(
      roadmapAccess({
        role: ROLES_READ.admin,
        member: NIA,
        assignable,
        self: false,
      }),
    ).toBe("admin")
    expect(
      roadmapAccess({
        role: ROLES_READ.viewer,
        member: NIA,
        assignable,
        self: false,
      }),
    ).toBe("viewer")
    expect(
      roadmapAccess({
        role: {
          id: "custom",
          name: "Reviewer",
          systemKey: null,
          permissions: ["tags:edit"],
        },
        member: NIA,
        assignable,
        self: false,
      }),
    ).toBe("none")
  })

  it("guards the signed-in person moving to a role that edits but may not assign", () => {
    expect(
      roadmapAccess({
        role: ROLES_READ.productLead,
        member: NIA,
        assignable,
        self: true,
      }),
    ).toBe("selfDemotion")
    expect(
      roadmapAccess({
        role: {
          ...ROLES_READ.productLead,
          permissions: ["roadmaps:edit", "assignments:manage"],
        },
        member: NIA,
        assignable,
        self: true,
      }),
    ).toBe("checklist")
  })

  it("reads the member's own role from who may be assigned when the roles couldn't be read", () => {
    const viewer = createTestMember("Huw Owen", { role: ROLES_READ.viewer })
    const admin = createTestMember("Bethan Hughes", { role: ROLES_READ.admin })
    expect(
      roadmapAccess({ role: undefined, member: NIA, assignable, self: false }),
    ).toBe("checklist")
    expect(
      roadmapAccess({
        role: undefined,
        member: viewer,
        assignable,
        self: false,
      }),
    ).toBe("viewer")
    expect(
      roadmapAccess({
        role: undefined,
        member: admin,
        assignable,
        self: false,
      }),
    ).toBe("admin")
    expect(
      roadmapAccess({
        role: undefined,
        member: CARYS,
        assignable,
        self: false,
      }),
    ).toBe("none")
  })
})
