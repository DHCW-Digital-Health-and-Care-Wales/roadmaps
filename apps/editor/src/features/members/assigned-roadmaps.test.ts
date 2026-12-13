import { describe, expect, it } from "vitest"

import type {
  Lead,
  RoadmapAssignments,
} from "@/domain/assignments/roadmap-assignments"
import type { Member } from "@/domain/members/member"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"

import {
  assignedRoadmapsOf,
  namesUnlistedRoadmap,
  type AssignmentReads,
} from "./assigned-roadmaps"
import { createTestMember, ROLES } from "./testing/test-members"

const ADMIN = createTestMember("Bethan Hughes", { role: ROLES.admin })
const LEAD = createTestMember("Carys Evans")
const NEW_LEAD = createTestMember("Nia Williams")
const VIEWER = createTestMember("Huw Owen", { role: ROLES.viewer })
const CUSTOM = createTestMember("Siân Morgan", {
  role: { id: "r-custom", name: "Auditor", systemKey: null },
})

const ZEBRA = createTestRoadmap("zebra", "Zebra crossings")
const APP = createTestRoadmap("app", "NHS Wales App")
const RECORDS = createTestRoadmap("records", "Shared care record")
const ROADMAPS = [ZEBRA, APP, RECORDS]

const lead = ({ personId, displayName }: Member): Lead => ({
  personId,
  displayName,
})

/** `led`'s roadmaps, each by its id, and who may be assigned. */
function assignments(
  led: readonly (readonly [Member, string])[],
  assignableMembers: readonly Member[] | null = [LEAD, NEW_LEAD],
): RoadmapAssignments {
  return {
    assignments: led.map(([member, roadmapLocation]) => ({
      ...lead(member),
      roadmapLocation,
    })),
    assignableMembers: assignableMembers?.map(lead) ?? null,
  }
}

const CARYS_LEADS = assignments([
  [LEAD, "zebra"],
  [LEAD, "app"],
])

function reads(overrides: Partial<AssignmentReads> = {}): AssignmentReads {
  return {
    assignments: CARYS_LEADS,
    roadmaps: ROADMAPS,
    loading: false,
    failed: false,
    healing: false,
    language: "en",
    ...overrides,
  }
}

const titles = (member: Member, given: AssignmentReads) => {
  const shown = assignedRoadmapsOf(member, given)
  return shown.kind === "roadmaps"
    ? shown.roadmaps.map(({ title }) => title.en)
    : shown
}

describe("assignedRoadmapsOf (STY-182, STY-169 D8, D11)", () => {
  it("lists the roadmaps a member leads, by title", () => {
    expect(titles(LEAD, reads())).toEqual(["NHS Wales App", "Zebra crossings"])
  })

  it.each([
    ["an Admin edits every roadmap", ADMIN, { kind: "all" }],
    ["a Viewer only reads them", VIEWER, { kind: "readOnly" }],
    [
      "a member who may lead roadmaps leads none yet",
      NEW_LEAD,
      { kind: "notLeading" },
    ],
    [
      "a role the organisation named itself, leading none, is not known",
      CUSTOM,
      { kind: "unknown", why: "none" },
    ],
  ])("says %s", (_, member, expected) => {
    expect(assignedRoadmapsOf(member, reads())).toEqual(expected)
  })

  it("takes who may lead roadmaps from the API, not the role's name", () => {
    const named = reads({
      assignments: assignments([], [CUSTOM]),
    })

    expect(assignedRoadmapsOf(CUSTOM, named)).toEqual({ kind: "notLeading" })
    expect(assignedRoadmapsOf(NEW_LEAD, named)).toEqual({
      kind: "unknown",
      why: "none",
    })
  })

  it("falls back on the role's shipped key only where the API doesn't say who may be assigned", () => {
    const unsaid = reads({ assignments: assignments([], null) })

    expect(assignedRoadmapsOf(NEW_LEAD, unsaid)).toEqual({
      kind: "notLeading",
    })
    expect(assignedRoadmapsOf(VIEWER, unsaid)).toEqual({ kind: "readOnly" })
    expect(assignedRoadmapsOf(CUSTOM, unsaid)).toEqual({
      kind: "unknown",
      why: "none",
    })
  })

  it("lists a custom role's roadmaps once the API lists their assignments", () => {
    const given = reads({ assignments: assignments([[CUSTOM, "records"]]) })

    expect(titles(CUSTOM, given)).toEqual(["Shared care record"])
  })

  it("loads every member's but an Admin's while either read is under way", () => {
    const loading = reads({ loading: true, assignments: undefined })

    expect(assignedRoadmapsOf(ADMIN, loading)).toEqual({ kind: "all" })
    for (const member of [LEAD, NEW_LEAD, VIEWER, CUSTOM]) {
      expect(assignedRoadmapsOf(member, loading)).toEqual({ kind: "loading" })
    }
  })

  it("never says a member leads none once a read has failed: not known, but an Admin's and a Viewer's", () => {
    const failed = reads({ failed: true, roadmaps: undefined })

    expect(assignedRoadmapsOf(ADMIN, failed)).toEqual({ kind: "all" })
    expect(assignedRoadmapsOf(VIEWER, failed)).toEqual({ kind: "readOnly" })
    for (const member of [LEAD, NEW_LEAD, CUSTOM]) {
      expect(assignedRoadmapsOf(member, failed)).toEqual({
        kind: "unknown",
        why: "failed",
      })
    }
  })

  describe("where the assignments name a roadmap the roadmaps read lacks", () => {
    const added = reads({
      assignments: assignments([
        [LEAD, "app"],
        [LEAD, "added"],
        [NEW_LEAD, "added"],
      ]),
    })

    it("loads while the roadmaps are read again, never leading none", () => {
      const healing = { ...added, healing: true }

      expect(assignedRoadmapsOf(LEAD, healing)).toEqual({ kind: "loading" })
      expect(assignedRoadmapsOf(NEW_LEAD, healing)).toEqual({
        kind: "loading",
      })
    })

    it("then shows the roadmaps found, or not known", () => {
      expect(titles(LEAD, added)).toEqual(["NHS Wales App"])
      expect(assignedRoadmapsOf(NEW_LEAD, added)).toEqual({
        kind: "unknown",
        why: "failed",
      })
    })
  })

  it("orders the titles as Welsh readers do, in Welsh", () => {
    const welsh = reads({
      assignments: assignments([
        [LEAD, "llyfr"],
        [LEAD, "lyw"],
      ]),
      roadmaps: [
        createTestRoadmap("llyfr", "Library", {
          title: { en: "Library", cy: "Llyfrgell" },
        }),
        createTestRoadmap("lyw", "Lywio"),
      ],
      language: "cy",
    })

    expect(titles(LEAD, welsh)).toEqual(["Lywio", "Library"])
  })
})

describe("namesUnlistedRoadmap", () => {
  it("says whether any assignment names a roadmap the roadmaps read lacks", () => {
    expect(namesUnlistedRoadmap(CARYS_LEADS, ROADMAPS)).toBe(false)
    expect(namesUnlistedRoadmap(CARYS_LEADS, [ZEBRA])).toBe(true)
  })
})
