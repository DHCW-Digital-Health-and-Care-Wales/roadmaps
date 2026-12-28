import { waitFor } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { RoadmapSnapshotDetail } from "@/domain/roadmap/roadmap-snapshot"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { makeSnapshotDetail } from "@/domain/roadmap/testing/test-snapshot"
import { AppError } from "@/lib/errors"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { createInMemorySnapshotsRepository } from "../testing/in-memory-snapshots-repository"
import { snapshotKeysFor } from "./snapshot-queries"
import { useSnapshotMetadataLookup } from "./use-snapshot-metadata-lookup"

const SESSION = createTestApiSession()
const SNAP_1 = "0190f1c2-0000-7000-8000-0000000000a1"
const SNAP_2 = "0190f1c2-0000-7000-8000-0000000000a2"

const ROADMAP = createTestRoadmap("nhs-wales-app", "NHS Wales App", {
  published: true,
  canEdit: true,
  canPublish: true,
  itemsLocation: "0190f1c2-0000-7000-8000-000000000010",
})

function makeSnapshot(id: string, createdAt: string): RoadmapSnapshotDetail {
  return makeSnapshotDetail(id, { createdAt })
}

describe("useSnapshotMetadataLookup (STY-218 D3, D5)", () => {
  it.each([
    { label: "disabled", snapshotId: SNAP_1, enabled: false },
    { label: "missing target snapshot", snapshotId: null, enabled: true },
  ])("returns idle when $label", ({ snapshotId, enabled }) => {
    const repo = createInMemorySnapshotsRepository({ snapshots: [] })
    const getSpy = vi.spyOn(repo, "getSnapshot")

    const { result } = renderHookWithProviders(
      () => useSnapshotMetadataLookup(ROADMAP, snapshotId, enabled),
      {
        authMode: "api",
        authState: apiConnected(SESSION),
        snapshotsRepositoryFor: () => repo,
        scope: () => "dhcw",
      },
    )

    expect(result.current).toEqual({ status: "idle" })
    expect(getSpy).not.toHaveBeenCalled()
  })

  it("resolves synchronously from detail cache or history list cache without a network read", () => {
    const cachedDetail = makeSnapshot(SNAP_1, "2026-12-10T09:00:00Z")
    const cachedFromList = makeSnapshot(SNAP_2, "2026-12-08T14:30:00Z")
    const repo = createInMemorySnapshotsRepository({ snapshots: [] })
    const getSpy = vi.spyOn(repo, "getSnapshot")
    const keys = snapshotKeysFor(SESSION.personId, "dhcw")

    let targetId = SNAP_1
    let enabled = false
    const rendered = renderHookWithProviders(
      () => useSnapshotMetadataLookup(ROADMAP, targetId, enabled),
      {
        authMode: "api",
        authState: apiConnected(SESSION),
        snapshotsRepositoryFor: () => repo,
        scope: () => "dhcw",
      },
    )
    rendered.queryClient.setQueryData(keys.detail(ROADMAP.id, SNAP_1), {
      status: "loaded",
      snapshot: cachedDetail,
    })
    rendered.queryClient.setQueryData(keys.list(ROADMAP.id, "all"), {
      pages: [
        {
          status: "loaded",
          page: { snapshots: [cachedFromList], nextBeforeRevision: null },
        },
      ],
      pageParams: [undefined],
    })
    enabled = true
    rendered.rerender()

    expect(rendered.result.current).toEqual({
      status: "loaded",
      metadata: cachedDetail,
    })

    targetId = SNAP_2
    rendered.rerender()
    expect(rendered.result.current).toEqual({
      status: "loaded",
      metadata: cachedFromList,
    })
    expect(getSpy).not.toHaveBeenCalled()
  })

  it("fetches an off-page snapshot by ID via useQuery and resolves to loaded", async () => {
    const offPage = makeSnapshot(SNAP_2, "2026-11-18T11:20:00Z")
    const repo = createInMemorySnapshotsRepository({ snapshots: [offPage] })
    const getSpy = vi.spyOn(repo, "getSnapshot")

    const { result } = renderHookWithProviders(
      () => useSnapshotMetadataLookup(ROADMAP, SNAP_2, true),
      {
        authMode: "api",
        authState: apiConnected(SESSION),
        snapshotsRepositoryFor: () => repo,
        scope: () => "dhcw",
      },
    )

    expect(result.current).toEqual({ status: "loading" })
    await waitFor(() => {
      expect(result.current).toEqual({ status: "loaded", metadata: offPage })
    })
    expect(getSpy).toHaveBeenCalledTimes(1)
  })

  it.each([
    {
      label: "not-found",
      respond: () => Promise.resolve({ status: "not-found" as const }),
    },
    {
      label: "unreadable",
      respond: () => Promise.resolve({ status: "unreadable" as const }),
    },
    {
      label: "non-retryable error",
      respond: () =>
        Promise.reject(new AppError("unknown", { message: "boom" })),
    },
  ])(
    "falls back to unavailable on $label without blocking",
    async ({ respond }) => {
      const repo = createInMemorySnapshotsRepository({
        snapshots: [],
        getSnapshot: respond,
      })

      const { result } = renderHookWithProviders(
        () => useSnapshotMetadataLookup(ROADMAP, SNAP_2, true),
        {
          authMode: "api",
          authState: apiConnected(SESSION),
          snapshotsRepositoryFor: () => repo,
          scope: () => "dhcw",
        },
      )

      await waitFor(() => {
        expect(result.current).toEqual({ status: "unavailable" })
      })
    },
  )

  it("expires auth centrally through QueryCache.onError on 401", async () => {
    const repo = createInMemorySnapshotsRepository({
      snapshots: [],
      getSnapshot: () =>
        Promise.reject(new AppError("unauthenticated", { status: 401 })),
    })

    const { result, authClient } = renderHookWithProviders(
      () => useSnapshotMetadataLookup(ROADMAP, SNAP_2, true),
      {
        authMode: "api",
        authState: apiConnected(SESSION),
        snapshotsRepositoryFor: () => repo,
        scope: () => "dhcw",
      },
    )

    await waitFor(() => {
      expect(result.current).toEqual({ status: "unavailable" })
    })
    expect(authClient.getSnapshot().status).toBe("expired")
  })
})
