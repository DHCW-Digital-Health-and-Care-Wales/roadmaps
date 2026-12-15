import { waitFor } from "@testing-library/svelte"
import { flushSync } from "svelte"
import { describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Family } from "@/domain/roadmap/family"
import type { PublishedStateOutcome } from "@/domain/roadmap/published-state"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  NO_CHANGES,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import {
  MEDICINES_AND_DIAGNOSTICS,
  TEST_FAMILIES,
} from "@/domain/roadmap/testing/test-lists"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { assignmentKeysFor } from "@/features/assignments/assignment-queries.svelte.ts"
import { AppError } from "@/lib/errors"

import { roadmapKeysFor } from "../hooks/roadmap-queries"
import { useRoadmaps } from "../hooks/use-roadmaps.svelte.ts"
import { holdCall } from "../testing/held-call"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { LET_GO } from "../testing/let-go"
import { renderRoadmapsHook } from "../testing/render-roadmaps-hook"
import { usePendingChangesStore } from "./pending-changes-context.svelte.ts"
import { usePublishedState } from "./use-published-state.svelte.ts"

const [dhcw] = createTestApiSession().memberships
if (!dhcw) throw new Error("No DHCW membership")
const both = createTestApiSession({
  memberships: [dhcw, { ...dhcw, tenantSlug: "cwm-aur" }],
})

/** A roadmap not published, with the same id in both tenants. */
const roadmap = createTestRoadmap("producta", "Product A roadmap", {
  published: false,
})

/** Edits pending in DHCW, sent with a publish. */
const CHANGES: RoadmapChanges = {
  ...NO_CHANGES,
  roadmap: {
    familyId: { base: "", value: MEDICINES_AND_DIAGNOSTICS.id },
  },
}

/**
 * The roadmap's published state in the tab's scope, which a test moves via `moveTo`,
 * with its publish held open until `release()`, then answered with `outcome`, and
 * `changes` pending in DHCW when given.
 */
function renderHeldPublish(
  outcome: () => Promise<PublishedStateOutcome>,
  changes?: RoadmapChanges,
) {
  const { held, release, released } = holdCall(outcome)
  const repository = createInMemoryRoadmapRepository([roadmap])
  vi.spyOn(repository, "setRoadmapPublished").mockImplementation(held)
  const rendered = renderRoadmapsHook(
    () => ({
      state: usePublishedState(roadmap, []),
      store: usePendingChangesStore(),
    }),
    {
      authMode: "api",
      authState: apiConnected(both),
      repository,
      scope: "dhcw",
    },
  )
  const dhcwStore = rendered.result.current.store.current
  if (changes) {
    dhcwStore.update(roadmap.id, () => changes)
    flushSync()
  }
  /** Asks to publish and confirms, and waits for the write to be sent. */
  const publish = async () => {
    rendered.result.current.state.ask()
    flushSync()
    rendered.result.current.state.confirm()
    flushSync()
    await waitFor(() => {
      expect(held).toHaveBeenCalledOnce()
    })
  }
  const moveTo = async (tenantSlug: string) => {
    await rendered.setScope(tenantSlug)
    flushSync()
  }
  const answer = async () => {
    release()
    await released
    // Let the write's finally block and state updates flush.
    await Promise.resolve()
    flushSync()
  }
  return { ...rendered, repository, dhcwStore, publish, moveTo, answer }
}

describe("usePublishedState's publish, bound to the tenant it was made in (STY-142 S2)", () => {
  it("is under way only in the tenant it was made in, not for the roadmap with the same id in another", async () => {
    const { result, publish, moveTo, answer } = renderHeldPublish(() =>
      Promise.resolve({ status: "set" }),
    )

    await publish()
    expect(result.current.state.pending).toBe(true)
    await moveTo("cwm-aur")
    expect(result.current.state.pending).toBe(false)
    expect(result.current.state.available).toBe(true)
    await moveTo("dhcw")
    expect(result.current.state.pending).toBe(true)

    await answer()
    await waitFor(() => {
      expect(result.current.state.pending).toBe(false)
    })
  })

  it("puts what it came to in the list of the tenant it was made in, and reads that tenant's again, though the tab has moved", async () => {
    const { queryClient, publish, moveTo, answer } = renderHeldPublish(() =>
      Promise.resolve({ status: "set" }),
    )
    const dhcwList = roadmapKeysFor("dhcw").list()
    const cwmAurList = roadmapKeysFor("cwm-aur").list()
    queryClient.setQueryData<readonly Roadmap[]>(dhcwList, [roadmap])
    queryClient.setQueryData<readonly Roadmap[]>(cwmAurList, [roadmap])

    await publish()
    await moveTo("cwm-aur")
    await answer()

    await waitFor(() => {
      expect(queryClient.getQueryState(dhcwList)?.isInvalidated).toBe(true)
    })
    expect(
      queryClient.getQueryData<readonly Roadmap[]>(dhcwList)?.[0]?.published,
    ).toBe(true)
    expect(
      queryClient.getQueryData<readonly Roadmap[]>(cwmAurList)?.[0]?.published,
    ).toBe(false)
    expect(queryClient.getQueryState(cwmAurList)?.isInvalidated).toBe(false)
  })

  it("rechecks the session and only the starting tenant's access on a forbidden write (STY-181)", async () => {
    const {
      queryClient,
      authClient,
      result,
      dhcwStore,
      publish,
      moveTo,
      answer,
    } = renderHeldPublish(
      () => Promise.reject(new AppError("forbidden")),
      CHANGES,
    )
    const here = assignmentKeysFor("dhcw")
    const there = assignmentKeysFor("cwm-aur")
    queryClient.setQueryData(here, { assignments: [], assignableMembers: [] })
    queryClient.setQueryData(there, { assignments: [], assignableMembers: [] })

    await publish()
    await moveTo("cwm-aur")
    await answer()

    await waitFor(() => {
      expect(dhcwStore.getSnapshot().publishing.size).toBe(0)
    })
    expect(queryClient.getQueryState(here)?.isInvalidated).toBe(true)
    expect(queryClient.getQueryState(there)?.isInvalidated).toBe(false)
    expect(
      authClient.mode === "api" && authClient.refreshSession,
    ).toHaveBeenCalledOnce()
    expect(authClient.reportUnauthenticated).not.toHaveBeenCalled()
    expect(dhcwStore.getSnapshot().changes.get(roadmap.id)).toBe(CHANGES)
    expect(result.current.store.current.getSnapshot().notices.size).toBe(0)
  })

  it("holds a lost answer for the tenant it was made in, though the tab has moved", async () => {
    const { heldState, publish, moveTo, answer } = renderHeldPublish(() =>
      Promise.resolve({ status: "unconfirmed" }),
    )

    await publish()
    await moveTo("cwm-aur")
    await answer()

    await waitFor(() => {
      expect(heldState.writeHold.getSnapshot()?.request).toMatchObject({
        write: "published",
        landed: false,
        tenantSlug: "dhcw",
      })
    })
  })

  describe.each(LET_GO)("once %s while it is under way", (_letGo, discard) => {
    it.each<[string, () => Promise<PublishedStateOutcome>]>([
      ["set", () => Promise.resolve({ status: "set" })],
      ["lost", () => Promise.resolve({ status: "unconfirmed" })],
      [
        "not listed",
        () =>
          Promise.resolve({
            status: "not-listed",
            unlisted: {
              fields: [{ field: "familyId", id: MEDICINES_AND_DIAGNOSTICS.id }],
              tags: [],
              organisationIds: [],
            },
          }),
      ],
      ["failed", () => Promise.reject(new AppError("network"))],
      ["forbidden", () => Promise.reject(new AppError("forbidden"))],
    ])(
      "changes nothing the person held, %s (STY-149 S3)",
      async (_came, outcome) => {
        const {
          result,
          heldState,
          authClient,
          queryClient,
          dhcwStore,
          publish,
          answer,
        } = renderHeldPublish(outcome, CHANGES)
        const dhcwList = roadmapKeysFor("dhcw").list()

        await publish()
        discard(heldState)
        flushSync()
        // Read again by whoever holds the tab next.
        queryClient.setQueryData<readonly Roadmap[]>(dhcwList, [roadmap])
        const assignments = assignmentKeysFor("dhcw")
        queryClient.setQueryData(assignments, {
          assignments: [],
          assignableMembers: [],
        })
        await answer()

        await waitFor(() => {
          expect(result.current.state.pending).toBe(false)
        })
        expect(queryClient.getQueryState(assignments)?.isInvalidated).toBe(
          false,
        )
        expect(
          authClient.mode === "api" && authClient.refreshSession,
        ).not.toHaveBeenCalled()

        const { changes, notices, publishing } = dhcwStore.getSnapshot()
        expect(changes.size).toBe(0)
        expect(notices.size).toBe(0)
        expect(publishing.size).toBe(0)
        expect(result.current.state.notice).toBeNull()
        expect(heldState.writeHold.getSnapshot()).toBeNull()
        expect(queryClient.getQueryData<readonly Roadmap[]>(dhcwList)).toEqual([
          roadmap,
        ])
        expect(queryClient.getQueryState(dhcwList)?.isInvalidated).toBe(false)
      },
    )
  })

  it("names choices no longer listed by the lists as they were when it began, keeping the edits sent (STY-149 S3)", async () => {
    const { queryClient, dhcwStore, result, publish, answer } =
      renderHeldPublish(
        () =>
          Promise.resolve({
            status: "not-listed",
            unlisted: {
              fields: [{ field: "familyId", id: MEDICINES_AND_DIAGNOSTICS.id }],
              tags: [],
              organisationIds: [],
            },
          }),
        CHANGES,
      )
    const families = roadmapKeysFor("dhcw").families()
    queryClient.setQueryData<readonly Family[]>(families, TEST_FAMILIES)

    await publish()
    queryClient.setQueryData<readonly Family[]>(families, [])
    await answer()

    await waitFor(() => {
      expect(result.current.state.pending).toBe(false)
    })
    expect(dhcwStore.getSnapshot().notices.get(roadmap.id)).toEqual({
      action: "save",
      kind: "not-listed",
      unlisted: [{ list: "family", names: [MEDICINES_AND_DIAGNOSTICS.name] }],
    })
    expect(dhcwStore.getSnapshot().changes.get(roadmap.id)).toBe(CHANGES)
    expect(result.current.state.notice).toBeNull()
  })

  it("holds a landed publication after a failed read, then releases it without a notice on tenant removal (DEF-015, STY-181)", async () => {
    const repository = createInMemoryRoadmapRepository([roadmap])
    vi.spyOn(repository, "setRoadmapPublished").mockResolvedValue({
      status: "set",
    })
    const { result, heldState } = renderRoadmapsHook(
      () => ({
        roadmaps: useRoadmaps(),
        state: usePublishedState(roadmap, []),
      }),
      {
        authMode: "api",
        authState: apiConnected(both),
        repository,
        scope: "dhcw",
      },
    )
    await waitFor(() => {
      expect(result.current.roadmaps.data).toBeDefined()
    })
    vi.spyOn(repository, "listRoadmaps").mockRejectedValue(
      new AppError("network"),
    )

    result.current.state.ask()
    flushSync()
    result.current.state.confirm()
    flushSync()

    await waitFor(() => {
      expect(heldState.writeHold.getSnapshot()?.request).toMatchObject({
        write: "published",
        landed: true,
        tenantSlug: "dhcw",
      })
    })
    // Its notice waits for the hold's Refresh. Removing the tenant releases
    // that hold too, without bringing its notice back.
    expect(result.current.state.notice).toBeNull()
    heldState.discard("tenant-removed", "dhcw")
    await Promise.resolve() // Let the released hold settle.
    flushSync()
    expect(result.current.state.notice).toBeNull()
  })
})
