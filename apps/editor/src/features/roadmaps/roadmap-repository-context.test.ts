import { QueryClient } from "@tanstack/svelte-query"
import { render, waitFor } from "@testing-library/svelte"
import { flushSync } from "svelte"
import { describe, expect, it, vi } from "vitest"

import type { RoadmapRepository } from "@/domain/roadmap/roadmap-repository"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import AuthTestHost from "@/features/auth/testing/auth-test-host.svelte"
import { createFakeAuthClient } from "@/features/auth/testing/fake-auth-client"
import { AppError } from "@/lib/errors"
import { testState } from "@/test/test-effect-root.svelte.ts"
import { connected } from "@/test/connected-state"

import { createAppHeldState } from "./editing/held-state"
import {
  useHeldState,
  useHeldStateSnapshot,
} from "./editing/held-state-context.svelte.ts"
import { useGroupName } from "./hooks/use-group-name.svelte.ts"
import { useRoadmapsProblem } from "./hooks/use-roadmaps-problem.svelte.ts"
import { useRoadmap, useRoadmaps } from "./hooks/use-roadmaps.svelte.ts"
import {
  useRoadmapRepository,
  type RoadmapRepositoryFor,
} from "./roadmap-repository-context.svelte.ts"
import { useRoadmapKeys } from "./roadmap-scope.svelte.ts"
import ContractsTestHost from "./testing/contracts-test-host.svelte"
import { createInMemoryRoadmapRepository } from "./testing/in-memory-roadmap-repository"
import {
  useWriteHold,
  useWriteStamp,
  useWriteStart,
} from "./write-hold/write-hold-context.svelte.ts"

function setup(options: {
  scope?: string | null
  repositoryFor?: RoadmapRepositoryFor
  authClient?: ReturnType<typeof createFakeAuthClient>
  run: () => void
}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const authClient = options.authClient ?? createFakeAuthClient(connected)
  const heldState = createAppHeldState(queryClient)
  const rendered = render(ContractsTestHost, {
    queryClient,
    authClient,
    heldState,
    roadmapRepositoryFor: options.repositoryFor,
    scope: options.scope ?? null,
    run: options.run,
  })
  return { ...rendered, queryClient, authClient, heldState }
}

describe("useRoadmapRepository and useRoadmapKeys (STY-117 S1)", () => {
  it("returns the repository for the tab's scope, the one its query keys name", () => {
    const repository = createInMemoryRoadmapRepository()
    const repositoryFor = vi.fn<RoadmapRepositoryFor>(() => repository)
    let resolved: ReturnType<typeof useRoadmapRepository> | undefined
    let keys: ReturnType<typeof useRoadmapKeys> | undefined

    setup({
      scope: "dhcw",
      repositoryFor,
      run: () => {
        resolved = useRoadmapRepository()
        keys = useRoadmapKeys()
      },
    })

    expect(resolved?.current).toBe(repository)
    expect(keys?.current.list()).toEqual([
      "auth-scoped",
      "tenant",
      "dhcw",
      "roadmaps",
      "list",
    ])
    expect(repositoryFor).toHaveBeenCalledWith("dhcw")
    expect(repositoryFor).not.toHaveBeenCalledWith(null)
  })

  it("follows the scope as it changes", async () => {
    const repositories = new Map<string | null, RoadmapRepository>([
      ["dhcw", createInMemoryRoadmapRepository()],
      ["cwm-aur", createInMemoryRoadmapRepository()],
    ])
    let resolved: ReturnType<typeof useRoadmapRepository> | undefined
    let keys: ReturnType<typeof useRoadmapKeys> | undefined
    const run = () => {
      resolved = useRoadmapRepository()
      keys = useRoadmapKeys()
    }
    const rendered = setup({
      scope: "dhcw",
      repositoryFor: (slug) => repositories.get(slug) ?? null,
      run,
    })
    expect(resolved?.current).toBe(repositories.get("dhcw"))
    expect(keys?.current.all).toContain("dhcw")

    await rendered.rerender({
      queryClient: rendered.queryClient,
      authClient: rendered.authClient,
      heldState: rendered.heldState,
      roadmapRepositoryFor: (slug: string | null) =>
        repositories.get(slug) ?? null,
      scope: "cwm-aur",
      run,
    })

    expect(resolved?.current).toBe(repositories.get("cwm-aur"))
    expect(keys?.current.all).toContain("cwm-aur")
  })

  it("is null, without throwing, when the scope has no repository", () => {
    let resolved: ReturnType<typeof useRoadmapRepository> | undefined
    setup({
      scope: null,
      repositoryFor: () => null,
      run: () => {
        resolved = useRoadmapRepository()
      },
    })
    expect(resolved?.current).toBeNull()
  })

  it("throws outside provideRoadmapRepository()", () => {
    expect(() =>
      render(AuthTestHost, {
        run: () => {
          useRoadmapRepository()
        },
      }),
    ).toThrow(/after provideRoadmapRepository\(\)/)
  })
})

describe("useRoadmaps, useRoadmap, useRoadmapsProblem and useGroupName", () => {
  it("loads roadmaps under the active tenant scope and selects a single roadmap reactively", async () => {
    const productA = createTestRoadmap("producta", "Product A")
    const productB = createTestRoadmap("productb", "Product B")
    const repo = createInMemoryRoadmapRepository([productA, productB])
    const selectedId = testState("producta")
    let listQuery: ReturnType<typeof useRoadmaps> | undefined
    let singleQuery: ReturnType<typeof useRoadmap> | undefined

    setup({
      scope: "dhcw",
      repositoryFor: () => repo,
      run: () => {
        listQuery = useRoadmaps()
        singleQuery = useRoadmap(() => selectedId.value)
      },
    })

    await waitFor(() => {
      expect(listQuery?.data).toEqual([productA, productB])
    })
    expect(singleQuery?.data).toEqual(productA)

    selectedId.value = "productb"
    flushSync()
    await waitFor(() => {
      expect(singleQuery?.data).toEqual(productB)
    })

    selectedId.value = "missing"
    flushSync()
    await waitFor(() => {
      expect(singleQuery?.data).toBeNull()
    })
  })

  it("reports session expiry or query errors through useRoadmapsProblem and formats group names", () => {
    const queryError = testState<Error | null>(null)
    let problem: ReturnType<typeof useRoadmapsProblem> | undefined
    let groupName: ReturnType<typeof useGroupName> | undefined

    const { authClient } = setup({
      run: () => {
        problem = useRoadmapsProblem(() => queryError.value)
        groupName = useGroupName()
      },
    })

    expect(problem?.current).toBeNull()
    queryError.value = new AppError("network")
    flushSync()
    expect(problem?.current?.kind).toBe("network")

    // Leftover unauthenticated error is ignored while connected.
    queryError.value = new AppError("unauthenticated")
    flushSync()
    expect(problem?.current).toBeNull()

    authClient.setState({ status: "expired" })
    flushSync()
    expect(problem?.current?.kind).toBe("unauthenticated")

    expect(groupName?.({ key: "none", family: null, roadmaps: [] })).toEqual({
      text: "No product family",
      lang: undefined,
    })
  })
})

describe("held-state and write-hold contexts", () => {
  it("exposes reactive held state and captures tenant scope at write start", () => {
    let held: ReturnType<typeof useHeldState> | undefined
    let snapshot: ReturnType<typeof useHeldStateSnapshot> | undefined
    let hold: ReturnType<typeof useWriteHold> | undefined
    let stamp: ReturnType<typeof useWriteStamp> | undefined
    let start: ReturnType<typeof useWriteStart> | undefined

    const { heldState } = setup({
      scope: "dhcw",
      run: () => {
        held = useHeldState()
        snapshot = useHeldStateSnapshot()
        hold = useWriteHold()
        stamp = useWriteStamp()
        start = useWriteStart()
      },
    })

    expect(held).toBe(heldState)
    heldState.holdTenant("dhcw")
    flushSync()
    expect(snapshot?.current.tenants.has("dhcw")).toBe(true)

    const s = stamp?.()
    expect(s).toBeDefined()
    const started = start?.()
    expect(started?.letGo()).toBe(false)
    heldState.discard("tenant-removed", "dhcw")
    expect(started?.letGo()).toBe(true)
    expect(hold).toBeTypeOf("function")
  })
})
