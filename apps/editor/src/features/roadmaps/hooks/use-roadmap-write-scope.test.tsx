import { QueryObserver } from "@tanstack/react-query"
import { act } from "@testing-library/react"
import { describe, expect, it, onTestFinished, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Conflict } from "@/domain/roadmap/roadmap-changes"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { createInMemoryRoadmapRepository } from "@/features/roadmaps/testing/in-memory-roadmap-repository"
import { AppError } from "@/lib/errors"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { roadmapKeysFor } from "./roadmap-queries"
import { snapshotKeysFor } from "./snapshot-queries"
import {
  type RoadmapWriteCall,
  useRoadmapWriteScope,
  useRoadmapWriteSettlement,
} from "./use-roadmap-write-scope"

const PERSON_A = "019b0000-0000-7000-8000-00000000000a"
const PERSON_B = "019b0000-0000-7000-8000-00000000000b"
const SNAP_1 = "019b0000-0000-7000-8000-000000001001"
const DRAFT_ITEM = createTestRoadmapItem("Current draft item")

function seedSnapshotCache(
  queryClient: ReturnType<typeof renderHookWithProviders>["queryClient"],
  personId: string,
) {
  const keys = snapshotKeysFor(personId, "dhcw")
  const emptyPage = {
    pages: [
      { status: "loaded", page: { snapshots: [], nextBeforeRevision: null } },
    ],
    pageParams: [undefined],
  }
  queryClient.setQueryData(keys.list("app", "all"), emptyPage)
  queryClient.setQueryData(keys.list("app", "published"), emptyPage)
  queryClient.setQueryData(keys.detail("app", SNAP_1), { status: "not-found" })
  return keys
}

describe("useRoadmapWriteSettlement snapshot reconciliation (STY-188 S8, D14)", () => {
  it("invalidates both history filters and details under the start-bound personId on success without overwriting draft items", async () => {
    const repository = createInMemoryRoadmapRepository(
      [createTestRoadmap("app", "App")],
      { app: [DRAFT_ITEM] },
    )
    const sessionA = createTestApiSession({ personId: PERSON_A })
    const { result, queryClient, authClient } = renderHookWithProviders(
      () => ({
        startScope: useRoadmapWriteScope(),
        settle: useRoadmapWriteSettlement("app"),
      }),
      {
        authMode: "api",
        authState: apiConnected(sessionA),
        scope: () => "dhcw",
        repository,
      },
    )

    const keysA = seedSnapshotCache(queryClient, PERSON_A)
    const keysB = seedSnapshotCache(queryClient, PERSON_B)
    queryClient.setQueryData(roadmapKeysFor("dhcw").items("app"), [DRAFT_ITEM])

    const scope = result.current.startScope()
    // Even if another person signs in before settlement, the start-bound personId is targeted.
    act(() => {
      authClient.setState(
        apiConnected(createTestApiSession({ personId: PERSON_B })),
      )
    })

    const call: RoadmapWriteCall = { scope, readBack: false }
    await act(async () => {
      await result.current.settle({ status: "published" }, null, call)
    })

    expect(
      queryClient.getQueryState(keysA.list("app", "all"))?.isInvalidated,
    ).toBe(true)
    expect(
      queryClient.getQueryState(keysA.list("app", "published"))?.isInvalidated,
    ).toBe(true)
    expect(
      queryClient.getQueryState(keysA.detail("app", SNAP_1))?.isInvalidated,
    ).toBe(true)
    expect(
      queryClient.getQueryState(keysB.list("app", "all"))?.isInvalidated,
    ).toBe(false)
    expect(
      queryClient.getQueryData(roadmapKeysFor("dhcw").items("app")),
    ).toEqual([DRAFT_ITEM])
  })

  it("skips snapshot invalidation when the write rejected with an error or when the scope was let go", async () => {
    const repository = createInMemoryRoadmapRepository(
      [createTestRoadmap("app", "App")],
      { app: [DRAFT_ITEM] },
    )
    const sessionA = createTestApiSession({ personId: PERSON_A })
    const { result, queryClient } = renderHookWithProviders(
      () => ({
        startScope: useRoadmapWriteScope(),
        settle: useRoadmapWriteSettlement("app"),
      }),
      {
        authMode: "api",
        authState: apiConnected(sessionA),
        scope: () => "dhcw",
        repository,
      },
    )

    const keysA = seedSnapshotCache(queryClient, PERSON_A)
    const scope = result.current.startScope()

    await act(async () => {
      await result.current.settle(null, new AppError("network"), {
        scope,
        readBack: false,
      })
    })
    expect(
      queryClient.getQueryState(keysA.list("app", "all"))?.isInvalidated,
    ).toBe(false)

    await act(async () => {
      await result.current.settle({ status: "published" }, null, {
        scope: { ...scope, letGo: () => true },
        readBack: false,
      })
    })
    expect(
      queryClient.getQueryState(keysA.list("app", "all"))?.isInvalidated,
    ).toBe(false)
  })
})

describe("useRoadmapWriteSettlement's family and category lists (STY-271 S3)", () => {
  const conflict = (field: "categoryId" | "title"): Conflict => ({
    subject: "roadmap",
    field,
    base: "",
    pending: "mine",
    current: "theirs",
  })

  it.each([
    [
      "a choice no longer listed",
      true,
      { status: "not-listed", unlisted: { fields: [], items: [] } },
    ],
    [
      "someone else's change of category",
      true,
      { status: "refused", conflicts: [conflict("categoryId")] },
    ],
    [
      "someone else's change of title",
      false,
      { status: "refused", conflicts: [conflict("title")] },
    ],
    ["a save", false, { status: "published" }],
  ])(
    "after %s, are read again (%o) without holding up the write",
    async (_name, readAgain, outcome) => {
      const { result, queryClient } = renderHookWithProviders(
        () => ({
          startScope: useRoadmapWriteScope(),
          settle: useRoadmapWriteSettlement("app"),
        }),
        { scope: () => "dhcw" },
      )
      const keys = roadmapKeysFor("dhcw")
      const reads = [keys.families(), keys.categories()].map((queryKey) => {
        const read = vi.fn(() => new Promise<never>(() => undefined))
        queryClient.setQueryData(queryKey, [])
        const observer = new QueryObserver(queryClient, {
          queryKey,
          queryFn: read,
          staleTime: Infinity,
        })
        onTestFinished(observer.subscribe(() => undefined))
        return read
      })

      await act(() =>
        result.current.settle(outcome, null, {
          scope: result.current.startScope(),
          readBack: false,
        }),
      )

      for (const read of reads) {
        expect(read).toHaveBeenCalledTimes(readAgain ? 1 : 0)
      }
    },
  )
})

describe("useRoadmapWriteSettlement's tags (STY-253 D6)", () => {
  it.each([
    ["a write that landed", null, false, true],
    ["a write that failed", new AppError("network"), false, false],
    ["a write its scope let go of", null, true, false],
  ])("after %s", async (_name, error, letGo, readAgain) => {
    const { result, queryClient } = renderHookWithProviders(
      () => ({
        startScope: useRoadmapWriteScope(),
        settle: useRoadmapWriteSettlement("app"),
      }),
      { scope: () => "dhcw" },
    )
    const isStale = (tenantSlug: string) =>
      queryClient.getQueryState(roadmapKeysFor(tenantSlug).tags())
        ?.isInvalidated
    for (const tenantSlug of ["dhcw", "cwm-aur"]) {
      queryClient.setQueryData(roadmapKeysFor(tenantSlug).tags(), [])
    }

    await act(() =>
      result.current.settle({ status: "published" }, error, {
        scope: { ...result.current.startScope(), letGo: () => letGo },
        readBack: false,
      }),
    )

    expect(isStale("dhcw")).toBe(readAgain)
    expect(isStale("cwm-aur")).toBe(false)
  })
})
