import { describe, expect, it } from "vitest"

import type { PinnedFootTone } from "@/components/layout/pinned-foot"
import type { ScratchTag } from "@/domain/roadmap/roadmap-scratch-repository"

import type { EditingHoldReason } from "./editing-hold-context"
import {
  applyResolvedTags,
  blockedDiscardOutcome,
  blockedSaveOutcome,
  editingHoldReason,
  holdsDiscard,
  holdsPublish,
  roadmapFootTone,
  scratchFootTone,
  type ScratchSyncPhase,
  showsOrphanNotice,
} from "./scratch-sync-policy"

describe("blockedSaveOutcome (STY-226)", () => {
  it.each<[ScratchSyncPhase, "enqueue" | "run", boolean, unknown]>([
    [
      "idle",
      "enqueue",
      true,
      { kind: "resolve", outcome: { status: "blocked" } },
    ],
    [
      "loading",
      "enqueue",
      true,
      { kind: "resolve", outcome: { status: "blocked" } },
    ],
    [
      "load-failed",
      "run",
      true,
      { kind: "resolve", outcome: { status: "blocked" } },
    ],
    [
      "saving",
      "enqueue",
      true,
      { kind: "resolve", outcome: { status: "blocked" } },
    ],
    [
      "discarding",
      "enqueue",
      true,
      { kind: "resolve", outcome: { status: "blocked" } },
    ],
    [
      "stale-conflict",
      "enqueue",
      true,
      { kind: "resolve", outcome: { status: "version-conflict" } },
    ],
    [
      "unreadable",
      "run",
      true,
      { kind: "resolve", outcome: { status: "unreadable" } },
    ],
    [
      "sync-invalid",
      "enqueue",
      true,
      { kind: "resolve", outcome: { status: "invalid" } },
    ],
    [
      "not-found",
      "run",
      true,
      { kind: "resolve", outcome: { status: "roadmap-not-found" } },
    ],
    [
      "synced",
      "enqueue",
      false,
      { kind: "resolve", outcome: { status: "blocked" } },
    ],
    ["synced", "enqueue", true, null],
    ["syncing", "run", true, null],
    ["sync-failed", "enqueue", true, null],
  ])("maps phase %s at %s (canEdit=%s)", (phase, at, canEdit, expected) => {
    expect(
      blockedSaveOutcome(
        { phase, error: "network", canEdit, canPublish: true },
        "save-draft",
        at,
      ),
    ).toEqual(expected)
  })

  it("blocks save-and-publish when canPublish is false while allowing save-draft (ADR-019, STY-217)", () => {
    for (const phase of ["synced", "syncing", "sync-failed"] as const) {
      expect(
        blockedSaveOutcome(
          { phase, error: "network", canEdit: true, canPublish: false },
          "save-and-publish",
          "enqueue",
        ),
      ).toEqual({ kind: "resolve", outcome: { status: "blocked" } })
      expect(
        blockedSaveOutcome(
          { phase, error: "network", canEdit: true, canPublish: false },
          "save-draft",
          "enqueue",
        ),
      ).toBeNull()
    }
    expect(
      blockedSaveOutcome(
        { phase: "synced", error: null, canEdit: true, canPublish: false },
        "save-and-publish",
        "run",
      ),
    ).toEqual({ kind: "resolve", outcome: { status: "blocked" } })
  })

  it("rejects with typed AppError on forbidden, unauthenticated and run-time sync-failed", () => {
    expect(
      blockedSaveOutcome(
        { phase: "forbidden", error: null, canEdit: true, canPublish: true },
        "save-draft",
        "enqueue",
      ),
    ).toMatchObject({
      kind: "reject",
      error: { kind: "forbidden", status: 403 },
    })
    expect(
      blockedSaveOutcome(
        {
          phase: "unauthenticated",
          error: null,
          canEdit: true,
          canPublish: true,
        },
        "save-draft",
        "run",
      ),
    ).toMatchObject({
      kind: "reject",
      error: { kind: "unauthenticated", status: 401 },
    })
    expect(
      blockedSaveOutcome(
        {
          phase: "sync-failed",
          error: "rate-limited",
          canEdit: true,
          canPublish: true,
        },
        "save-draft",
        "run",
      ),
    ).toMatchObject({ kind: "reject", error: { kind: "rate-limited" } })
  })
})

describe("blockedDiscardOutcome (STY-226)", () => {
  it.each<
    [ScratchSyncPhase, "enqueue" | "run", "write" | "discard" | null, unknown]
  >([
    [
      "idle",
      "enqueue",
      null,
      { kind: "resolve", outcome: { status: "blocked" } },
    ],
    [
      "loading",
      "enqueue",
      null,
      { kind: "resolve", outcome: { status: "blocked" } },
    ],
    [
      "load-failed",
      "run",
      null,
      { kind: "resolve", outcome: { status: "blocked" } },
    ],
    [
      "saving",
      "enqueue",
      null,
      { kind: "resolve", outcome: { status: "blocked" } },
    ],
    [
      "discarding",
      "enqueue",
      null,
      { kind: "resolve", outcome: { status: "blocked" } },
    ],
    [
      "unreadable",
      "enqueue",
      null,
      { kind: "resolve", outcome: { status: "blocked" } },
    ],
    [
      "stale-conflict",
      "enqueue",
      null,
      { kind: "resolve", outcome: { status: "version-conflict" } },
    ],
    [
      "not-found",
      "run",
      null,
      { kind: "resolve", outcome: { status: "not-found" } },
    ],
    ["synced", "enqueue", null, null],
    ["syncing", "run", null, null],
    ["sync-invalid", "enqueue", null, null],
    ["forbidden", "enqueue", null, null],
    ["sync-failed", "enqueue", "write", null],
    ["sync-failed", "run", "discard", null],
  ])(
    "maps phase %s at %s (failedOperation=%s)",
    (phase, at, failedOperation, expected) => {
      expect(
        blockedDiscardOutcome({ phase, failedOperation, error: "network" }, at),
      ).toEqual(expected)
    },
  )

  it("rejects on unauthenticated and run-time write sync-failed", () => {
    expect(
      blockedDiscardOutcome(
        { phase: "unauthenticated", failedOperation: null, error: null },
        "enqueue",
      ),
    ).toMatchObject({
      kind: "reject",
      error: { kind: "unauthenticated", status: 401 },
    })
    expect(
      blockedDiscardOutcome(
        { phase: "sync-failed", failedOperation: "write", error: "network" },
        "run",
      ),
    ).toMatchObject({ kind: "reject", error: { kind: "network" } })
  })
})

describe("applyResolvedTags (STY-226)", () => {
  it("keys state by requestedEn even when the API echoes a differently folded name and skips blank echoed names", () => {
    const pending = new Map<string, ScratchTag>([
      ["cafe", { id: "pending-1", en: "Cafe", cy: "" }],
      ["blank-echo", { id: "pending-2", en: "Blank Echo", cy: "" }],
    ])
    const resolved = new Map<string, ScratchTag>()

    const rewritten = applyResolvedTags(
      [
        {
          requestedId: "pending-1",
          requestedEn: "Cafe",
          tag: { id: "tenant-1", en: "Café", cy: "Caffi" },
        },
        {
          requestedId: "pending-2",
          requestedEn: "Blank Echo",
          tag: { id: "tenant-2", en: "   ", cy: "" },
        },
      ],
      pending,
      resolved,
    )

    expect(rewritten).toBe(true)
    expect(pending.has("cafe")).toBe(false)
    expect(resolved.get("cafe")).toEqual({
      id: "tenant-1",
      en: "Cafe",
      cy: "Caffi",
    })
    // Blank echoed name is ignored so no empty key ever reaches indexSeededTags.
    expect(resolved.has("")).toBe(false)
    expect(pending.has("blank-echo")).toBe(true)
  })
})

describe("UI phase predicates (STY-186)", () => {
  interface PhaseExpectation {
    readonly reason: EditingHoldReason | null
    readonly publishHeld: boolean
    readonly discardHeld: boolean
    readonly showsOrphans: boolean
    readonly tone: PinnedFootTone
  }

  // Compile-checked against every `ScratchSyncPhase` so adding a phase requires a row here.
  const PHASE_TABLE: Record<ScratchSyncPhase, PhaseExpectation> = {
    idle: {
      reason: "loading",
      publishHeld: true,
      discardHeld: true,
      showsOrphans: true,
      tone: "info",
    },
    loading: {
      reason: "loading",
      publishHeld: true,
      discardHeld: true,
      showsOrphans: true,
      tone: "info",
    },
    "load-failed": {
      reason: "load-failed",
      publishHeld: true,
      discardHeld: true,
      showsOrphans: true,
      tone: "destructive",
    },
    synced: {
      reason: null,
      publishHeld: false,
      discardHeld: false,
      showsOrphans: true,
      tone: "info",
    },
    syncing: {
      reason: null,
      publishHeld: false,
      discardHeld: false,
      showsOrphans: true,
      tone: "info",
    },
    saving: {
      reason: null,
      publishHeld: false,
      discardHeld: true,
      showsOrphans: true,
      tone: "info",
    },
    discarding: {
      reason: null,
      publishHeld: true,
      discardHeld: true,
      showsOrphans: true,
      tone: "info",
    },
    "sync-failed": {
      reason: null,
      publishHeld: true,
      discardHeld: false,
      showsOrphans: true,
      tone: "destructive",
    },
    "sync-invalid": {
      reason: null,
      publishHeld: true,
      discardHeld: false,
      showsOrphans: true,
      tone: "destructive",
    },
    "stale-conflict": {
      reason: "stale-conflict",
      publishHeld: true,
      discardHeld: true,
      showsOrphans: true,
      tone: "warning",
    },
    unreadable: {
      reason: "unreadable",
      publishHeld: true,
      discardHeld: true,
      showsOrphans: false,
      tone: "destructive",
    },
    forbidden: {
      reason: null,
      publishHeld: true,
      discardHeld: false,
      showsOrphans: false,
      tone: "warning",
    },
    "not-found": {
      reason: null,
      publishHeld: true,
      discardHeld: false,
      showsOrphans: false,
      tone: "destructive",
    },
    unauthenticated: {
      reason: null,
      publishHeld: false,
      discardHeld: false,
      showsOrphans: true,
      tone: "info",
    },
  }

  it.each(
    Object.entries(PHASE_TABLE) as [ScratchSyncPhase, PhaseExpectation][],
  )(
    "maps phase %s consistently across all UI predicates",
    (phase, expected) => {
      expect(editingHoldReason(phase, false)).toBeNull()
      const reason = editingHoldReason(phase, true)
      expect(reason).toBe(expected.reason)
      expect(holdsPublish({ phase }, reason !== null)).toBe(
        expected.publishHeld,
      )
      expect(holdsDiscard({ phase }, reason !== null)).toBe(
        expected.discardHeld,
      )
      expect(showsOrphanNotice({ phase, droppedOrphanCount: 2 })).toBe(
        expected.showsOrphans,
      )
      expect(scratchFootTone(phase)).toBe(expected.tone)
    },
  )

  it("handles null snapshots, zero dropped orphans and external editing holds", () => {
    expect(holdsPublish(null, false)).toBe(false)
    expect(holdsDiscard(null, false)).toBe(false)
    expect(holdsPublish({ phase: "synced" }, true)).toBe(true)
    expect(holdsDiscard({ phase: "synced" }, true)).toBe(true)
    expect(showsOrphanNotice({ phase: "synced", droppedOrphanCount: 0 })).toBe(
      false,
    )
    expect(scratchFootTone(null)).toBe("info")
  })

  it.each([
    [
      "scratch destructive phase wins over outcomes",
      { phase: "sync-failed", draftMode: true, outcomeKind: "refused" },
      "destructive",
    ],
    [
      "scratch warning phase wins over outcomes",
      { phase: "stale-conflict", draftMode: true, outcomeKind: "failed" },
      "warning",
    ],
    [
      "Sheets mode ignores draft outcome tones",
      { phase: null, draftMode: false, outcomeKind: "refused" },
      "info",
    ],
    [
      "API-mode save failure uses destructive tone",
      { phase: "synced", draftMode: true, outcomeKind: "failed" },
      "destructive",
    ],
    [
      "API-mode save-and-publish snapshot unreadable uses destructive tone",
      {
        phase: "synced",
        draftMode: true,
        outcomeKind: "snapshot-unreadable",
      },
      "destructive",
    ],
    [
      "API-mode snapshot publish failure uses destructive tone",
      { phase: "synced", draftMode: true, publishSnapshotKind: "failed" },
      "destructive",
    ],
    [
      "API-mode snapshot unreadable uses destructive tone",
      {
        phase: "synced",
        draftMode: true,
        publishSnapshotKind: "snapshot-unreadable",
      },
      "destructive",
    ],
    [
      "API-mode co-lead conflict refusal (2B3) uses warning tone",
      { phase: "synced", draftMode: true, outcomeKind: "refused" },
      "warning",
    ],
    [
      "API-mode not-listed refusal uses warning tone",
      { phase: "synced", draftMode: true, outcomeKind: "not-listed" },
      "warning",
    ],
    [
      "API-mode tag-limit refusal uses warning tone",
      { phase: "synced", draftMode: true, outcomeKind: "tag-limit-reached" },
      "warning",
    ],
    [
      "API-mode incomplete-publication recovery notice uses warning tone",
      { phase: "synced", draftMode: true, outcomeKind: "saved-not-published" },
      "warning",
    ],
    [
      "API-mode publication conflict info notice keeps info tone",
      { phase: "synced", draftMode: true, publishSnapshotKind: "changed" },
      "info",
    ],
  ] as const)("roadmapFootTone: %s", (_label, input, expected) => {
    expect(roadmapFootTone(input)).toBe(expected)
  })
})
