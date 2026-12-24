import { QueryClient, QueryObserver } from "@tanstack/react-query"
import { describe, expect, it, vi } from "vitest"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import {
  authScopedQueryKey,
  tenantQueryKey,
} from "@/features/auth/auth-scoped-queries"
import { AppError } from "@/lib/errors"
import { deferred, flushMicrotasks } from "@/test/deferred"

import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import {
  cachedRoadmapItems,
  categoryListQueryOptions,
  familyListQueryOptions,
  organisationListQueryOptions,
  patchCachedScratchPresence,
  roadmapItemsQueryOptions,
  roadmapKeyScope,
  roadmapKeysFor,
  roadmapListQueryOptions,
} from "./roadmap-queries"

const sheetsKeys = roadmapKeysFor(null)

describe("roadmapKeysFor", () => {
  it("keeps the Sheets keys as they were, under the auth-scoped root", () => {
    expect(sheetsKeys.all).toEqual([...authScopedQueryKey, "roadmaps"])
    expect(sheetsKeys.list()).toEqual(["auth-scoped", "roadmaps", "list"])
    expect(sheetsKeys.items("producta")).toEqual([
      "auth-scoped",
      "roadmaps",
      "items",
      "producta",
    ])
    expect(sheetsKeys.families()).toEqual([
      "auth-scoped",
      "roadmaps",
      "families",
    ])
    expect(sheetsKeys.categories()).toEqual([
      "auth-scoped",
      "roadmaps",
      "categories",
    ])
    expect(sheetsKeys.organisations()).toEqual([
      "auth-scoped",
      "roadmaps",
      "organisations",
    ])
  })

  it.each([
    ["the list", (keys: ReturnType<typeof roadmapKeysFor>) => keys.list()],
    [
      "one roadmap's items",
      (keys: ReturnType<typeof roadmapKeysFor>) => keys.items("producta"),
    ],
    [
      "the families",
      (keys: ReturnType<typeof roadmapKeysFor>) => keys.families(),
    ],
    [
      "the categories",
      (keys: ReturnType<typeof roadmapKeysFor>) => keys.categories(),
    ],
    [
      "the organisations",
      (keys: ReturnType<typeof roadmapKeysFor>) => keys.organisations(),
    ],
    ["the tags", (keys: ReturnType<typeof roadmapKeysFor>) => keys.tags()],
  ])("puts %s under the tenant's root", (_name, keyOf) => {
    const root = tenantQueryKey("dhcw")

    expect(keyOf(roadmapKeysFor("dhcw")).slice(0, root.length)).toEqual(root)
  })

  it("keys each tenant's data apart from Sheets and from each other", () => {
    const keys = [
      sheetsKeys.list(),
      roadmapKeysFor("dhcw").list(),
      roadmapKeysFor("other").list(),
    ].map((key) => JSON.stringify(key))

    expect(new Set(keys).size).toBe(3)
  })
})

describe("removing one tenant's cache", () => {
  it.each([
    ["Sheets", null, true],
    ["another tenant", "other", true],
    ["the removed tenant", "dhcw", false],
  ])("leaves %s's data kept: %s", (_scope, tenantSlug, kept) => {
    const queryClient = new QueryClient()
    const keys = roadmapKeysFor(tenantSlug)
    queryClient.setQueryData(keys.list(), ["roadmap"])
    queryClient.setQueryData(keys.items("producta"), ["item"])

    queryClient.removeQueries({ queryKey: tenantQueryKey("dhcw") })

    expect(queryClient.getQueryData(keys.list())).toEqual(
      kept ? ["roadmap"] : undefined,
    )
    expect(queryClient.getQueryData(keys.items("producta"))).toEqual(
      kept ? ["item"] : undefined,
    )
  })
})

describe("roadmapKeyScope", () => {
  it.each([
    ["a Sheets list", sheetsKeys.list(), null, ["roadmaps", "list"]],
    [
      "a Sheets roadmap's items",
      sheetsKeys.items("producta"),
      null,
      ["roadmaps", "items", "producta"],
    ],
    [
      "a tenant's list",
      roadmapKeysFor("dhcw").list(),
      "dhcw",
      ["roadmaps", "list"],
    ],
    [
      "a tenant's roadmap items",
      roadmapKeysFor("dhcw").items("producta"),
      "dhcw",
      ["roadmaps", "items", "producta"],
    ],
  ])("reads the tenant and tail of %s", (_name, key, tenantSlug, tail) => {
    expect(roadmapKeyScope(key)).toEqual({ tenantSlug, tail })
  })

  it.each([
    ["a key of another feature under the root", ["auth-scoped", "families"]],
    ["a key outside the auth-scoped root", ["roadmaps", "list"]],
    [
      "a tenant key that is not a roadmap's",
      ["auth-scoped", "tenant", "dhcw", "other"],
    ],
  ])("reads nothing of %s", (_name, key) => {
    expect(roadmapKeyScope(key)).toBeUndefined()
  })
})

describe("cachedRoadmapItems (STY-129 S3)", () => {
  it("gives a roadmap's items as cached under its own scope alone", () => {
    const queryClient = new QueryClient()
    const dhcw = [createTestRoadmapItem("DHCW's")]
    const sheets = [createTestRoadmapItem("Sheets'")]
    queryClient.setQueryData(roadmapKeysFor("dhcw").items("producta"), dhcw)
    queryClient.setQueryData(sheetsKeys.items("producta"), sheets)

    expect(cachedRoadmapItems(queryClient, "dhcw", "producta")).toBe(dhcw)
    expect(cachedRoadmapItems(queryClient, null, "producta")).toBe(sheets)
    expect(
      cachedRoadmapItems(queryClient, "cwm-aur", "producta"),
    ).toBeUndefined()
  })
})

describe("roadmapListQueryOptions", () => {
  it("loads the list from the repository, under the keys given", async () => {
    const roadmaps = [createTestRoadmap("producta", "Product A roadmap")]
    const queryClient = new QueryClient()
    const options = roadmapListQueryOptions(
      createInMemoryRoadmapRepository(roadmaps),
      roadmapKeysFor("dhcw"),
    )

    expect(options.queryKey).toEqual(roadmapKeysFor("dhcw").list())
    await expect(queryClient.query(options)).resolves.toEqual(roadmaps)
  })
})

describe("roadmapItemsQueryOptions", () => {
  it("loads one roadmap's items from the repository", async () => {
    const items = [createTestRoadmapItem("First")]
    const repository = createInMemoryRoadmapRepository(
      [createTestRoadmap("producta", "Product A roadmap")],
      { producta: items },
    )

    await expect(
      new QueryClient().query(
        roadmapItemsQueryOptions(repository, sheetsKeys, "producta"),
      ),
    ).resolves.toEqual(items)
  })
})

describe("the family, category and organisation query options", () => {
  it("load each list from the repository, or none without one", async () => {
    const roadmap = createTestRoadmap("producta", "Product A roadmap", {
      family: { en: "Single Record", cy: "Cofnod Sengl" },
      familyId: "fc29g5b9",
      colour: "#12a3c9",
    })
    const repository = createInMemoryRoadmapRepository(
      [roadmap],
      {},
      {
        categories: null,
      },
    )
    const queryClient = new QueryClient()

    await expect(
      queryClient.query(familyListQueryOptions(repository, sheetsKeys)),
    ).resolves.toEqual([
      {
        id: "fc29g5b9",
        name: { en: "Single Record", cy: "Cofnod Sengl" },
        colour: "#12a3c9",
      },
    ])
    await expect(
      queryClient.query(categoryListQueryOptions(repository, sheetsKeys)),
    ).resolves.toBeNull()
    expect(
      organisationListQueryOptions(repository, roadmapKeysFor("dhcw")).queryKey,
    ).toEqual(roadmapKeysFor("dhcw").organisations())
  })
})

describe("patchCachedScratchPresence (STY-189 D12–D14)", () => {
  it("patches one roadmap's hasScratch in the tenant's cached list while preserving dataUpdatedAt", () => {
    const queryClient = new QueryClient()
    const updatedAt = 1_700_000_000_000
    const first = createTestRoadmap("producta", "NHS Wales App", {
      canEdit: true,
      hasScratch: false,
    })
    const second = createTestRoadmap("productb", "Care Records", {
      canEdit: true,
      hasScratch: false,
    })
    const otherTenant = createTestRoadmap("producta", "Other App", {
      canEdit: true,
      hasScratch: false,
    })
    queryClient.setQueryData(roadmapKeysFor("dhcw").list(), [first, second], {
      updatedAt,
    })
    queryClient.setQueryData(roadmapKeysFor("cwm-aur").list(), [otherTenant], {
      updatedAt,
    })

    patchCachedScratchPresence(queryClient, "dhcw", "producta", true, {
      origin: "write",
    })

    const dhcwState = queryClient.getQueryState<readonly Roadmap[]>(
      roadmapKeysFor("dhcw").list(),
    )
    expect(dhcwState?.dataUpdatedAt).toBe(updatedAt)
    expect(dhcwState?.data).toEqual([{ ...first, hasScratch: true }, second])
    expect(queryClient.getQueryData(roadmapKeysFor("cwm-aur").list())).toEqual([
      otherTenant,
    ])

    patchCachedScratchPresence(queryClient, "dhcw", "producta", false, {
      origin: "write",
    })
    expect(
      queryClient.getQueryData<readonly Roadmap[]>(
        roadmapKeysFor("dhcw").list(),
      )?.[0]?.hasScratch,
    ).toBe(false)
    expect(
      queryClient.getQueryState(roadmapKeysFor("dhcw").list())?.dataUpdatedAt,
    ).toBe(updatedAt)
  })

  it("never sets hasScratch to true on a roadmap whose cached canEdit is false", () => {
    const queryClient = new QueryClient()
    const viewerRoadmap = createTestRoadmap("producta", "NHS Wales App", {
      canEdit: false,
      hasScratch: false,
    })
    const initial = [viewerRoadmap]
    queryClient.setQueryData(roadmapKeysFor("dhcw").list(), initial)

    patchCachedScratchPresence(queryClient, "dhcw", "producta", true, {
      origin: "write",
    })

    expect(queryClient.getQueryData(roadmapKeysFor("dhcw").list())).toBe(
      initial,
    )
  })

  it("is a no-op when the list is unread, the roadmap is absent, or hasScratch already matches", () => {
    const queryClient = new QueryClient()
    patchCachedScratchPresence(queryClient, "dhcw", "producta", true, {
      origin: "write",
    })
    expect(
      queryClient.getQueryData(roadmapKeysFor("dhcw").list()),
    ).toBeUndefined()

    const initial = [
      createTestRoadmap("producta", "NHS Wales App", {
        canEdit: true,
        hasScratch: true,
      }),
    ]
    queryClient.setQueryData(roadmapKeysFor("dhcw").list(), initial)

    patchCachedScratchPresence(queryClient, "dhcw", "producta", true, {
      origin: "write",
    })
    patchCachedScratchPresence(queryClient, "dhcw", "missing", true, {
      origin: "write",
    })

    expect(queryClient.getQueryData(roadmapKeysFor("dhcw").list())).toBe(
      initial,
    )
  })

  it("preserves an active list-refresh error while patching hasScratch (STY-189 S5, D14)", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const key = roadmapKeysFor("dhcw").list()
    const initial = [
      createTestRoadmap("producta", "NHS Wales App", {
        canEdit: true,
        hasScratch: false,
      }),
    ]
    const listError = new AppError("network")
    const listRoadmaps = vi
      .fn<() => Promise<Roadmap[]>>()
      .mockResolvedValueOnce(initial)
      .mockRejectedValueOnce(listError)

    await queryClient.query({ queryKey: key, queryFn: listRoadmaps })
    const updatedAt = queryClient.getQueryState(key)?.dataUpdatedAt
    await expect(
      queryClient.query({ queryKey: key, queryFn: listRoadmaps }),
    ).rejects.toBe(listError)

    expect(queryClient.getQueryState(key)).toMatchObject({
      status: "error",
      error: listError,
      isInvalidated: true,
    })

    patchCachedScratchPresence(queryClient, "dhcw", "producta", true, {
      origin: "write",
    })

    expect(queryClient.getQueryData<readonly Roadmap[]>(key)).toEqual([
      { ...initial[0], hasScratch: true },
    ])
    expect(queryClient.getQueryState(key)).toMatchObject({
      status: "error",
      error: listError,
      isInvalidated: true,
      dataUpdatedAt: updatedAt,
    })
  })

  it("keeps session-end invalidation intact on a successful cached list so reconnect still refetches (STY-189 D14)", async () => {
    const queryClient = new QueryClient()
    const key = roadmapKeysFor("dhcw").list()
    const initial = [
      createTestRoadmap("producta", "NHS Wales App", {
        canEdit: true,
        hasScratch: false,
      }),
    ]
    queryClient.setQueryData(key, initial)
    await queryClient.invalidateQueries({ queryKey: key, refetchType: "none" })
    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true)

    patchCachedScratchPresence(queryClient, "dhcw", "producta", true, {
      origin: "write",
    })

    expect(queryClient.getQueryData<readonly Roadmap[]>(key)).toEqual([
      { ...initial[0], hasScratch: true },
    ])
    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true)
  })

  it("supersedes an already in-flight list read when scratch presence flips so an older GET cannot overwrite it (STY-189 D12–D13)", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const key = roadmapKeysFor("dhcw").list()
    const clean = createTestRoadmap("producta", "NHS Wales App", {
      canEdit: true,
      hasScratch: false,
    })
    const withScratch = { ...clean, hasScratch: true }
    queryClient.setQueryData(key, [clean])

    const staleRead = deferred<Roadmap[]>()
    const freshRead = deferred<Roadmap[]>()
    const listRoadmaps = vi
      .fn<() => Promise<Roadmap[]>>()
      .mockReturnValueOnce(staleRead.promise)
      .mockReturnValueOnce(freshRead.promise)

    const observer = new QueryObserver<Roadmap[]>(queryClient, {
      queryKey: key,
      queryFn: listRoadmaps,
      enabled: true,
      staleTime: 60_000,
    })
    const unsubscribe = observer.subscribe(() => undefined)
    try {
      const firstRefetch = observer.refetch()
      await flushMicrotasks()
      expect(listRoadmaps).toHaveBeenCalledTimes(1)
      expect(queryClient.getQueryState(key)?.fetchStatus).toBe("fetching")

      // Confirmed PUT arrives while the older GET is still in flight.
      patchCachedScratchPresence(queryClient, "dhcw", "producta", true, {
        origin: "write",
      })
      await flushMicrotasks()

      // A newer list read starts; even if the older GET resolves late with false, the
      // confirmed presence is not overwritten.
      expect(listRoadmaps).toHaveBeenCalledTimes(2)
      staleRead.resolve([clean])
      await flushMicrotasks()
      expect(queryClient.getQueryData<readonly Roadmap[]>(key)).toEqual([
        withScratch,
      ])

      freshRead.resolve([withScratch])
      await flushMicrotasks()
      await firstRefetch.catch(() => undefined)
      expect(queryClient.getQueryData<readonly Roadmap[]>(key)).toEqual([
        withScratch,
      ])
    } finally {
      unsubscribe()
    }
  })

  it("cancels an inactive in-flight list fetch cleanly without leaving fetchStatus stuck on fetching (STY-189 D12–D13)", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const key = roadmapKeysFor("dhcw").list()
    const clean = createTestRoadmap("producta", "NHS Wales App", {
      canEdit: true,
      hasScratch: false,
    })
    const withScratch = { ...clean, hasScratch: true }
    queryClient.setQueryData(key, [clean])

    const staleRead = deferred<Roadmap[]>()
    const inFlight = queryClient.query({
      queryKey: key,
      queryFn: () => staleRead.promise,
    })
    await flushMicrotasks()
    expect(queryClient.getQueryState(key)?.fetchStatus).toBe("fetching")
    expect(queryClient.isFetching({ queryKey: key })).toBe(1)

    patchCachedScratchPresence(queryClient, "dhcw", "producta", true, {
      origin: "write",
    })

    expect(queryClient.getQueryData<readonly Roadmap[]>(key)).toEqual([
      withScratch,
    ])
    expect(queryClient.getQueryState(key)).toMatchObject({
      fetchStatus: "idle",
      isInvalidated: true,
    })
    expect(queryClient.isFetching({ queryKey: key })).toBe(0)

    staleRead.resolve([clean])
    await inFlight.catch(() => undefined)
    await flushMicrotasks()
    expect(queryClient.getQueryData<readonly Roadmap[]>(key)).toEqual([
      withScratch,
    ])
  })

  it("ignores a delayed scratch read superseded by a newer list observation, while keeping confirmed writes (STY-189 S5, D11)", () => {
    const queryClient = new QueryClient()
    const key = roadmapKeysFor("dhcw").list()
    const withScratch = createTestRoadmap("producta", "NHS Wales App", {
      canEdit: true,
      hasScratch: true,
    })
    const withoutScratch = { ...withScratch, hasScratch: false }

    queryClient.setQueryData(key, [withScratch])
    const listRevisionAtStart =
      queryClient.getQueryState(key)?.dataUpdateCount ?? 0

    // Newer list refresh succeeds with hasScratch: false.
    queryClient.setQueryData(key, [withoutScratch])

    // Delayed scratch GET started before the refresh must not restore hasScratch: true.
    patchCachedScratchPresence(queryClient, "dhcw", "producta", true, {
      origin: "read",
      listRevisionAtStart,
    })
    expect(queryClient.getQueryData<readonly Roadmap[]>(key)).toEqual([
      withoutScratch,
    ])

    // A later confirmed write still updates cached hasScratch.
    patchCachedScratchPresence(queryClient, "dhcw", "producta", true, {
      origin: "write",
    })
    expect(queryClient.getQueryData<readonly Roadmap[]>(key)).toEqual([
      withScratch,
    ])
  })
})
