import { describe, expect, it } from "vitest"

import type { ScratchTag } from "@/domain/roadmap/roadmap-scratch-repository"

import {
  applyResolvedTags,
  blockedDiscardOutcome,
  blockedSaveOutcome,
  type ScratchSyncPhase,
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
      blockedSaveOutcome({ phase, error: "network", canEdit }, at),
    ).toEqual(expected)
  })

  it("rejects with typed AppError on forbidden, unauthenticated and run-time sync-failed", () => {
    expect(
      blockedSaveOutcome(
        { phase: "forbidden", error: null, canEdit: true },
        "enqueue",
      ),
    ).toMatchObject({
      kind: "reject",
      error: { kind: "forbidden", status: 403 },
    })
    expect(
      blockedSaveOutcome(
        { phase: "unauthenticated", error: null, canEdit: true },
        "run",
      ),
    ).toMatchObject({
      kind: "reject",
      error: { kind: "unauthenticated", status: 401 },
    })
    expect(
      blockedSaveOutcome(
        { phase: "sync-failed", error: "rate-limited", canEdit: true },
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
