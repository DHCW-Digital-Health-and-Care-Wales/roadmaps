import { describe, expect, it } from "vitest"

import {
  changeCueKind,
  combineRoadmapChangeCues,
  hasAnyChangeCue,
  NO_CHANGE_CUES,
  reconcileRoadmapChangeCues,
  roadmapChangeCues,
} from "./roadmap-change-cues"
import {
  NEVER_PUBLISHED,
  PUBLISHED_UP_TO_DATE,
  PUBLISHED_WITH_DRAFT,
} from "./testing/test-draft-status"
import { createTestRoadmap } from "./testing/test-roadmap"

describe("roadmapChangeCues (STY-189 S1, S4, S5, D11–D13)", () => {
  it("returns NO_CHANGE_CUES for a published up-to-date roadmap with no private edits", () => {
    const roadmap = createTestRoadmap("app", "NHS Wales App", {
      published: true,
      canEdit: true,
      hasScratch: false,
      draftStatus: PUBLISHED_UP_TO_DATE,
    })

    const cues = roadmapChangeCues(roadmap, false)
    expect(cues).toBe(NO_CHANGE_CUES)
    expect(hasAnyChangeCue(cues)).toBe(false)
  })

  it("never shows unpublished draft changes for an unpublished roadmap", () => {
    const unpublished = createTestRoadmap("records", "Care Records", {
      published: false,
      canEdit: true,
      hasScratch: false,
      draftStatus: NEVER_PUBLISHED,
    })
    const defensiveUnpublished = createTestRoadmap("records", "Care Records", {
      published: false,
      canEdit: true,
      hasScratch: false,
      draftStatus: {
        ...NEVER_PUBLISHED,
        hasUnpublishedChanges: true,
      },
    })

    expect(roadmapChangeCues(unpublished, false)).toBe(NO_CHANGE_CUES)
    expect(roadmapChangeCues(defensiveUnpublished, false)).toBe(NO_CHANGE_CUES)
  })

  it("shows unpublished draft changes to all members including Viewers", () => {
    const viewerRoadmap = createTestRoadmap("app", "NHS Wales App", {
      published: true,
      canEdit: false,
      canPublish: false,
      hasScratch: false,
      draftStatus: PUBLISHED_WITH_DRAFT,
    })

    expect(roadmapChangeCues(viewerRoadmap, false)).toEqual({
      unpublishedDraft: true,
      privateEdits: false,
    })
  })

  it("shows private edits for an editable roadmap from server scratch or unsynced local edits", () => {
    const withServerScratch = createTestRoadmap("app", "NHS Wales App", {
      published: true,
      canEdit: true,
      hasScratch: true,
      draftStatus: PUBLISHED_UP_TO_DATE,
    })
    const withLocalOnly = createTestRoadmap("app", "NHS Wales App", {
      published: false,
      canEdit: true,
      hasScratch: false,
      draftStatus: NEVER_PUBLISHED,
    })

    expect(roadmapChangeCues(withServerScratch, false)).toEqual({
      unpublishedDraft: false,
      privateEdits: true,
    })
    expect(roadmapChangeCues(withLocalOnly, true)).toEqual({
      unpublishedDraft: false,
      privateEdits: true,
    })
  })

  it("shows both cues together when a published roadmap has unpublished draft changes and private edits", () => {
    const roadmap = createTestRoadmap("app", "NHS Wales App", {
      published: true,
      canEdit: true,
      hasScratch: false,
      draftStatus: PUBLISHED_WITH_DRAFT,
    })

    const cues = roadmapChangeCues(roadmap, true)
    expect(cues).toEqual({
      unpublishedDraft: true,
      privateEdits: true,
    })
    expect(hasAnyChangeCue(cues)).toBe(true)
  })

  it("suppresses private edits immediately when edit access is lost (D12)", () => {
    const lostAccess = createTestRoadmap("app", "NHS Wales App", {
      published: true,
      canEdit: false,
      hasScratch: true,
      draftStatus: PUBLISHED_WITH_DRAFT,
    })

    expect(roadmapChangeCues(lostAccess, true)).toEqual({
      unpublishedDraft: true,
      privateEdits: false,
    })
  })

  it("omits unpublished draft changes when draftStatus is absent (Google Sheets shape)", () => {
    const sheetsRoadmap = createTestRoadmap("app", "NHS Wales App", {
      published: true,
      canEdit: true,
      hasScratch: false,
    })

    expect(roadmapChangeCues(sheetsRoadmap, false)).toBe(NO_CHANGE_CUES)
  })
})

describe("reconcileRoadmapChangeCues (STY-189 → STY-219)", () => {
  it("keeps only roadmaps with at least one cue and counts roadmaps with both cues once", () => {
    const roadmaps = [
      createTestRoadmap("never-published", "Care Records", {
        published: false,
        canEdit: true,
        hasScratch: false,
        draftStatus: NEVER_PUBLISHED,
      }),
      createTestRoadmap("up-to-date", "Prescribing", {
        published: true,
        canEdit: true,
        hasScratch: false,
        draftStatus: PUBLISHED_UP_TO_DATE,
      }),
      createTestRoadmap("draft-only", "Digital Maternity", {
        published: true,
        canEdit: false,
        hasScratch: false,
        draftStatus: PUBLISHED_WITH_DRAFT,
      }),
      createTestRoadmap("private-only", "Patient Portal", {
        published: false,
        canEdit: true,
        hasScratch: true,
        draftStatus: NEVER_PUBLISHED,
      }),
      createTestRoadmap("both", "NHS Wales App", {
        published: true,
        canEdit: true,
        hasScratch: false,
        draftStatus: PUBLISHED_WITH_DRAFT,
      }),
      createTestRoadmap("lost-access", "Labs", {
        published: true,
        canEdit: false,
        hasScratch: false,
        draftStatus: PUBLISHED_UP_TO_DATE,
      }),
    ]

    const reconciled = reconcileRoadmapChangeCues(
      roadmaps,
      new Set(["both", "lost-access", "unknown-id"]),
    )

    expect(reconciled.size).toBe(3)
    expect([...reconciled.entries()]).toEqual([
      ["draft-only", { unpublishedDraft: true, privateEdits: false }],
      ["private-only", { unpublishedDraft: false, privateEdits: true }],
      ["both", { unpublishedDraft: true, privateEdits: true }],
    ])
  })
})

describe("combineRoadmapChangeCues (STY-219 D3)", () => {
  it("returns NO_CHANGE_CUES when empty or no roadmap carries a cue", () => {
    expect(combineRoadmapChangeCues([])).toBe(NO_CHANGE_CUES)
    expect(combineRoadmapChangeCues([NO_CHANGE_CUES, NO_CHANGE_CUES])).toBe(
      NO_CHANGE_CUES,
    )
  })

  it("unions reasons across different roadmaps in a closed family", () => {
    expect(
      combineRoadmapChangeCues([
        NO_CHANGE_CUES,
        { unpublishedDraft: true, privateEdits: false },
      ]),
    ).toEqual({ unpublishedDraft: true, privateEdits: false })

    expect(
      combineRoadmapChangeCues([
        { unpublishedDraft: false, privateEdits: true },
        NO_CHANGE_CUES,
      ]),
    ).toEqual({ unpublishedDraft: false, privateEdits: true })

    expect(
      combineRoadmapChangeCues([
        { unpublishedDraft: true, privateEdits: false },
        { unpublishedDraft: false, privateEdits: true },
      ]),
    ).toEqual({ unpublishedDraft: true, privateEdits: true })

    // Accepts any iterable, such as Map.values() from reconcileRoadmapChangeCues.
    const map = new Map([
      ["a", { unpublishedDraft: true, privateEdits: false }],
      ["b", { unpublishedDraft: false, privateEdits: true }],
    ])
    expect(combineRoadmapChangeCues(map.values())).toEqual({
      unpublishedDraft: true,
      privateEdits: true,
    })
  })
})

describe("changeCueKind (STY-219)", () => {
  it.each([
    [NO_CHANGE_CUES, null],
    [{ unpublishedDraft: false, privateEdits: true }, "private"],
    [{ unpublishedDraft: true, privateEdits: false }, "draft"],
    [{ unpublishedDraft: true, privateEdits: true }, "both"],
  ] as const)("maps %o to %s", (cues, expected) => {
    expect(changeCueKind(cues)).toBe(expected)
  })
})
