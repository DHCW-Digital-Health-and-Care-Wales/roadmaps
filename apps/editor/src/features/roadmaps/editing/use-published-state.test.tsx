import { act, waitFor } from "@testing-library/react"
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
import { assignmentKeysFor } from "@/features/assignments/assignment-queries"
import { AppError } from "@/lib/errors"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { roadmapKeysFor } from "../hooks/roadmap-queries"
import { useRoadmaps } from "../hooks/use-roadmaps"
import { holdCall } from "../testing/held-call"
import { LET_GO } from "../testing/let-go"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { usePendingChangesStore } from "./pending-changes-context"
import {
  createControlledScratchRepository,
  saved,
  written,
} from "./testing/controlled-scratch-repository"
import { usePublishedState } from "./use-published-state"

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
 * The roadmap's published state in the tab's scope, which a test moves by setting
 * `scope.current` and rerendering, with its publish held open until `release()`, then
 * answered with `outcome`, and `changes` pending in DHCW when given.
 */
function renderHeldPublish(
  outcome: () => Promise<PublishedStateOutcome>,
  changes?: RoadmapChanges,
) {
  const { held, release, released } = holdCall(outcome)
  const repository = createInMemoryRoadmapRepository([roadmap])
  vi.spyOn(repository, "setRoadmapPublished").mockImplementation(held)
  const scope = { current: "dhcw" }
  const rendered = renderHookWithProviders(
    () => ({
      ...usePublishedState(roadmap, [], { scratchPublishHeld: false }),
      store: usePendingChangesStore(),
    }),
    {
      authMode: "api",
      authState: apiConnected(both),
      repository,
      scope: () => scope.current,
    },
  )
  const dhcwStore = rendered.result.current.store
  if (changes) {
    act(() => {
      dhcwStore.update(roadmap.id, () => changes)
    })
  }
  /** Asks to publish and confirms, and waits for the write to be sent. */
  const publish = async () => {
    act(() => {
      rendered.result.current.ask()
    })
    act(() => {
      rendered.result.current.confirm()
    })
    await waitFor(() => {
      expect(held).toHaveBeenCalledOnce()
    })
  }
  const moveTo = (tenantSlug: string) => {
    scope.current = tenantSlug
    rendered.rerender()
  }
  const answer = async () => {
    await act(async () => {
      release()
      await released
    })
  }
  return { ...rendered, repository, dhcwStore, publish, moveTo, answer }
}

describe("usePublishedState's publish, bound to the tenant it was made in (STY-142 S2)", () => {
  it("is under way only in the tenant it was made in, not for the roadmap with the same id in another", async () => {
    const { result, publish, moveTo, answer } = renderHeldPublish(() =>
      Promise.resolve({ status: "set" }),
    )

    await publish()
    expect(result.current.pending).toBe(true)
    moveTo("cwm-aur")
    expect(result.current.pending).toBe(false)
    expect(result.current.available).toBe(true)
    moveTo("dhcw")
    expect(result.current.pending).toBe(true)

    await answer()
    await waitFor(() => {
      expect(result.current.pending).toBe(false)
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
    moveTo("cwm-aur")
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
    moveTo("cwm-aur")
    await answer()

    expect(queryClient.getQueryState(here)?.isInvalidated).toBe(true)
    expect(queryClient.getQueryState(there)?.isInvalidated).toBe(false)
    expect(
      authClient.mode === "api" && authClient.refreshSession,
    ).toHaveBeenCalledOnce()
    expect(authClient.reportUnauthenticated).not.toHaveBeenCalled()
    expect(dhcwStore.getSnapshot().changes.get(roadmap.id)).toBe(CHANGES)
    expect(dhcwStore.getSnapshot().publishing.size).toBe(0)
    expect(result.current.store.getSnapshot().notices.size).toBe(0)
  })

  it("holds a lost answer for the tenant it was made in, though the tab has moved", async () => {
    const { heldState, publish, moveTo, answer } = renderHeldPublish(() =>
      Promise.resolve({ status: "unconfirmed" }),
    )

    await publish()
    moveTo("cwm-aur")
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
        act(() => {
          discard(heldState)
        })
        // Read again by whoever holds the tab next.
        queryClient.setQueryData<readonly Roadmap[]>(dhcwList, [roadmap])
        const assignments = assignmentKeysFor("dhcw")
        queryClient.setQueryData(assignments, {
          assignments: [],
          assignableMembers: [],
        })
        await answer()

        expect(queryClient.getQueryState(assignments)?.isInvalidated).toBe(
          false,
        )
        expect(
          authClient.mode === "api" && authClient.refreshSession,
        ).not.toHaveBeenCalled()

        await waitFor(() => {
          expect(result.current.pending).toBe(false)
        })
        const { changes, notices, publishing } = dhcwStore.getSnapshot()
        expect(changes.size).toBe(0)
        expect(notices.size).toBe(0)
        expect(publishing.size).toBe(0)
        expect(result.current.notice).toBeNull()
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
      expect(result.current.pending).toBe(false)
    })
    expect(dhcwStore.getSnapshot().notices.get(roadmap.id)).toEqual({
      action: "save",
      kind: "not-listed",
      unlisted: [{ list: "family", names: [MEDICINES_AND_DIAGNOSTICS.name] }],
    })
    expect(dhcwStore.getSnapshot().changes.get(roadmap.id)).toBe(CHANGES)
    expect(result.current.notice).toBeNull()
  })

  it("holds a landed publication after a failed read, then releases it without a notice on tenant removal (DEF-015, STY-181)", async () => {
    const repository = createInMemoryRoadmapRepository([roadmap])
    vi.spyOn(repository, "setRoadmapPublished").mockResolvedValue({
      status: "set",
    })
    const { result, heldState } = renderHookWithProviders(
      () => ({
        roadmaps: useRoadmaps(),
        state: usePublishedState(roadmap, [], { scratchPublishHeld: false }),
      }),
      {
        authMode: "api",
        authState: apiConnected(both),
        repository,
        scope: () => "dhcw",
      },
    )
    await waitFor(() => {
      expect(result.current.roadmaps.data).toBeDefined()
    })
    vi.spyOn(repository, "listRoadmaps").mockRejectedValue(
      new AppError("network"),
    )

    act(() => {
      result.current.state.ask()
    })
    act(() => {
      result.current.state.confirm()
    })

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
    await act(async () => {
      heldState.discard("tenant-removed", "dhcw")
      await Promise.resolve() // Let the released hold settle.
    })
    expect(result.current.state.notice).toBeNull()
  })
})

describe("usePublishedState via ScratchSyncController in API mode (STY-186 D16, D18)", () => {
  const VERSION_1 = "0190f1c2-0000-7000-8000-0000000000b1"
  const T1 = Date.parse("2026-12-18T10:00:00.000Z")

  async function renderControllerPublishedState(
    withChanges: RoadmapChanges | null = CHANGES,
  ) {
    const scratchDouble = createControlledScratchRepository()
    const repository = createInMemoryRoadmapRepository([roadmap])
    const repoSetPublishedSpy = vi.spyOn(repository, "setRoadmapPublished")
    const rendered = renderHookWithProviders(
      () => ({
        roadmaps: useRoadmaps(),
        ...usePublishedState(roadmap, [], { scratchPublishHeld: false }),
        store: usePendingChangesStore(),
      }),
      {
        authMode: "api",
        authState: apiConnected(both),
        repository,
        scratchRepositoryFor: (tenant) =>
          tenant === "dhcw" ? scratchDouble.repository : null,
        scope: () => "dhcw",
      },
    )
    await waitFor(() => {
      expect(rendered.result.current.roadmaps.data).toBeDefined()
    })
    const controller = rendered.heldState.scratchSync.controllerFor(
      "dhcw",
      roadmap.id,
    )
    if (!controller) throw new Error("Expected scratch sync controller")
    const hydrating = controller.hydrate(roadmap, [])
    scratchDouble.reads[0]?.control.resolve({ status: "absent" })
    await hydrating

    if (withChanges) {
      act(() => {
        rendered.result.current.store.update(roadmap.id, () => withChanges)
      })
      await waitFor(() => {
        expect(scratchDouble.writes).toHaveLength(1)
      })
      scratchDouble.writes[0]?.control.resolve(written(VERSION_1, T1))
      await waitFor(() => {
        expect(controller.getSnapshot().phase).toBe("synced")
        expect(controller.getSnapshot().version).toBe(VERSION_1)
      })
    }
    return {
      ...rendered,
      scratchDouble,
      repository,
      repoSetPublishedSpy,
      controller,
    }
  }

  it("routes Publish with pending edits through ScratchSyncController.publishWithChanges, never RoadmapRepository.setRoadmapPublished", async () => {
    const { result, scratchDouble, repoSetPublishedSpy, controller } =
      await renderControllerPublishedState(CHANGES)

    act(() => {
      result.current.ask()
    })
    act(() => {
      result.current.confirm()
    })
    await waitFor(() => {
      expect(scratchDouble.saveAndPublishes).toHaveLength(1)
    })
    expect(scratchDouble.saveAndPublishes[0]?.input).toMatchObject({
      scratchVersion: VERSION_1,
    })

    act(() => {
      scratchDouble.saveAndPublishes[0]?.control.resolve(
        saved({ ...roadmap, published: true }),
      )
    })
    await waitFor(() => {
      expect(result.current.pending).toBe(false)
    })

    expect(repoSetPublishedSpy).not.toHaveBeenCalled()
    expect(result.current.store.getSnapshot().changes.has(roadmap.id)).toBe(
      false,
    )
    expect(result.current.notice).toEqual({
      kind: "set",
      published: true,
      withChanges: true,
    })
    expect(controller.getSnapshot().version).toBeNull()
  })

  it("routes Mark as updated today with zero pending edits through ScratchSyncController.publishWithChanges (D16)", async () => {
    const { result, scratchDouble, repoSetPublishedSpy } =
      await renderControllerPublishedState(null)

    act(() => {
      result.current.ask()
    })
    act(() => {
      result.current.setMarkUpdated(true)
    })
    act(() => {
      result.current.confirm()
    })
    await waitFor(() => {
      expect(result.current.pending).toBe(true)
      expect(scratchDouble.writes).toHaveLength(1)
    })
    expect(
      scratchDouble.writes[0]?.input.changes.roadmap.lastUpdated,
    ).toMatchObject({ overwrite: true })
    scratchDouble.writes[0]?.control.resolve(written(VERSION_1, T1))

    await waitFor(() => {
      expect(scratchDouble.saveAndPublishes).toHaveLength(1)
    })

    act(() => {
      scratchDouble.saveAndPublishes[0]?.control.resolve(
        saved({ ...roadmap, published: true }),
      )
    })
    await waitFor(() => {
      expect(result.current.pending).toBe(false)
    })

    expect(repoSetPublishedSpy).not.toHaveBeenCalled()
    expect(result.current.notice).toEqual({
      kind: "set",
      published: true,
      withChanges: false,
    })
  })

  it("keeps standalone Publish without edits or Mark as updated today on RoadmapRepository.setRoadmapPublished", async () => {
    const { result, scratchDouble, repoSetPublishedSpy } =
      await renderControllerPublishedState(null)

    act(() => {
      result.current.ask()
    })
    act(() => {
      result.current.confirm()
    })

    await waitFor(() => {
      expect(repoSetPublishedSpy).toHaveBeenCalledOnce()
    })
    expect(scratchDouble.saveAndPublishes).toHaveLength(0)
    expect(scratchDouble.writes).toHaveLength(0)
  })

  it("follows an already-saved uncertain Save on an unpublished roadmap with standalone Publish using the refreshed draftStatus instead of a stale closure (STY-186 D16, STY-227 S1)", async () => {
    const savedSnapshotId = "0190f1c2-0000-7000-8000-0000000000dd"
    const {
      result,
      controller,
      scratchDouble,
      repository,
      repoSetPublishedSpy,
    } = await renderControllerPublishedState(CHANGES)

    // Simulate an earlier `save-draft` (not `save-and-publish`) that committed on the server
    // (advancing latestSnapshotId) but returned 502, leaving `uncertainSave` with `mode: "save-draft"`.
    repository.coLead((roadmaps) => {
      const target = roadmaps.find((each) => each.id === roadmap.id)
      if (target) {
        target.draftStatus = {
          latestSnapshotId: savedSnapshotId,
          publication: null,
          hasUnpublishedChanges: false,
        }
      }
    })
    const failedSave = controller.saveDraft()
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })
    act(() => {
      scratchDouble.draftSaves[0]?.control.reject(
        new AppError("unknown", { status: 502 }),
      )
    })
    await expect(failedSave).rejects.toMatchObject({ status: 502 })

    // Now the lead asks to Publish roadmap: GET .../scratch returns absent (the earlier
    // Save already consumed the scratch, leaving the roadmap still unpublished).
    act(() => {
      result.current.ask()
    })
    act(() => {
      result.current.confirm()
    })
    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(2)
    })
    act(() => {
      scratchDouble.reads[1]?.control.resolve({ status: "absent" })
    })

    // Must NOT drop the publish: follows up with standalone setRoadmapPublished({ published: true })
    // carrying the freshly read-back Roadmap (and its updated draftStatus.latestSnapshotId).
    await waitFor(() => {
      expect(repoSetPublishedSpy).toHaveBeenCalledOnce()
    })
    expect(repoSetPublishedSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        id: roadmap.id,
        draftStatus: {
          latestSnapshotId: savedSnapshotId,
          publication: null,
          hasUnpublishedChanges: false,
        },
      }),
      { published: true, changes: undefined },
    )
    await waitFor(() => {
      expect(result.current.pending).toBe(false)
    })
    expect(result.current.notice).toEqual({
      kind: "set",
      published: true,
      withChanges: false,
    })
  })

  it("clears draftStatus.publication and hasUnpublishedChanges in cache on unpublish even when read-back fails (STY-228)", async () => {
    const publishedApiRoadmap = createTestRoadmap("producta", "NHS Wales App", {
      published: true,
      draftStatus: {
        latestSnapshotId: "0190f1c2-0000-7000-8000-0000000000s2",
        publication: {
          snapshotId: "0190f1c2-0000-7000-8000-0000000000s1",
          publishedAt: "2026-12-10T12:00:00Z",
        },
        hasUnpublishedChanges: true,
      },
    })
    const repository = createInMemoryRoadmapRepository([publishedApiRoadmap])
    const listSpy = vi.spyOn(repository, "listRoadmaps")
    const rendered = renderHookWithProviders(
      () => ({
        list: useRoadmaps(),
        state: usePublishedState(publishedApiRoadmap, [], {
          scratchPublishHeld: false,
        }),
      }),
      {
        authMode: "api",
        authState: apiConnected(both),
        repository,
        scope: () => "dhcw",
      },
    )
    await waitFor(() => {
      expect(rendered.result.current.list.data).toHaveLength(1)
    })

    // Fail the post-write read-back so only onSuccess's cache patch applies.
    listSpy.mockRejectedValue(new AppError("network"))

    act(() => {
      rendered.result.current.state.ask()
    })
    act(() => {
      rendered.result.current.state.confirm()
    })

    await waitFor(() => {
      const cached = rendered.queryClient.getQueryData<readonly Roadmap[]>(
        roadmapKeysFor("dhcw").list(),
      )?.[0]
      expect(cached?.published).toBe(false)
      expect(cached?.draftStatus).toEqual({
        latestSnapshotId: "0190f1c2-0000-7000-8000-0000000000s2",
        publication: null,
        hasUnpublishedChanges: false,
      })
    })
  })
})
