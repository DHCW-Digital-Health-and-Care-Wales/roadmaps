import { act, waitFor } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Family } from "@/domain/roadmap/family"
import {
  NO_CHANGES,
  type PublishOutcome,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import {
  MEDICINES_AND_DIAGNOSTICS,
  TEST_FAMILIES,
} from "@/domain/roadmap/testing/test-lists"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { assignmentKeysFor } from "@/features/assignments/assignment-queries"
import { AppError } from "@/lib/errors"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { roadmapKeysFor } from "../hooks/roadmap-queries"
import { useRoadmapItems } from "../hooks/use-roadmap-items"
import { useRoadmaps } from "../hooks/use-roadmaps"
import { holdCall } from "../testing/held-call"
import { LET_GO } from "../testing/let-go"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { editItem } from "./pending-changes"
import { usePendingChangesStore } from "./pending-changes-context"
import {
  createControlledScratchRepository,
  saved,
  written,
} from "./testing/controlled-scratch-repository"
import { usePublish } from "./use-publish"

const [dhcw] = createTestApiSession().memberships
if (!dhcw) throw new Error("No DHCW membership")
const both = createTestApiSession({
  memberships: [dhcw, { ...dhcw, tenantSlug: "cwm-aur" }],
})

/** A roadmap with the same id in both tenants. */
const roadmap = createTestRoadmap("producta", "Product A roadmap")

const CHANGES: RoadmapChanges = {
  ...NO_CHANGES,
  roadmap: {
    title: { base: "Product A roadmap", value: "Product A" },
    familyId: { base: "", value: MEDICINES_AND_DIAGNOSTICS.id },
  },
}

/**
 * The roadmap's publish in the tab's scope, which a test moves by setting
 * `scope.current` and rerendering, with `CHANGES` pending in DHCW and its write held
 * open until `answer()`, then answered with `outcome`, or failing with it.
 */
function renderHeldPublish(
  outcome: PublishOutcome | AppError,
  published = roadmap.published,
) {
  const { held, release, released } = holdCall(() =>
    outcome instanceof AppError
      ? Promise.reject(outcome)
      : Promise.resolve(outcome),
  )
  const repository = createInMemoryRoadmapRepository([
    { ...roadmap, published },
  ])
  vi.spyOn(repository, "publishRoadmapChanges").mockImplementation(held)
  const scope = { current: "dhcw" }
  const rendered = renderHookWithProviders(
    () => ({
      publish: usePublish({ ...roadmap, published }),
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
  act(() => {
    dhcwStore.update(roadmap.id, () => CHANGES)
  })
  let publishing: Promise<void> = Promise.resolve()
  /** Publishes, and waits for the write to be sent. */
  const publish = async () => {
    act(() => {
      publishing = rendered.result.current.publish()
    })
    await waitFor(() => {
      expect(held).toHaveBeenCalledOnce()
    })
  }
  const moveTo = (tenantSlug: string) => {
    scope.current = tenantSlug
    rendered.rerender()
  }
  /** Answers the write, and waits for the publish to end. */
  const answer = async () => {
    await act(async () => {
      release()
      await released
      await publishing
    })
  }
  return { ...rendered, repository, dhcwStore, publish, moveTo, answer }
}

describe("usePublish, bound to the tenant it was made in (STY-149 S3, as STY-142 S2)", () => {
  it("settles the changes, says so and reads the roadmap again in the tenant it was made in, though the tab has moved", async () => {
    const { result, queryClient, dhcwStore, publish, moveTo, answer } =
      renderHeldPublish({ status: "published" })
    const dhcwItems = roadmapKeysFor("dhcw").items(roadmap.id)
    const cwmAurItems = roadmapKeysFor("cwm-aur").items(roadmap.id)
    queryClient.setQueryData(dhcwItems, [])
    queryClient.setQueryData(cwmAurItems, [])

    await publish()
    moveTo("cwm-aur")
    await answer()

    expect(dhcwStore.getSnapshot().changes.has(roadmap.id)).toBe(false)
    expect(dhcwStore.getSnapshot().notices.get(roadmap.id)).toEqual({
      action: "publish",
      kind: "published",
    })
    expect(result.current.store.getSnapshot().notices.size).toBe(0)
    expect(queryClient.getQueryState(dhcwItems)?.isInvalidated).toBe(true)
    expect(queryClient.getQueryState(cwmAurItems)?.isInvalidated).toBe(false)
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
    } = renderHeldPublish(new AppError("forbidden"))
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
    expect(dhcwStore.getSnapshot().notices.get(roadmap.id)).toMatchObject({
      kind: "failed",
      error: "forbidden",
    })
    expect(result.current.store.getSnapshot().notices.size).toBe(0)
  })

  it("holds a lost answer for the tenant it was made in, though the tab has moved", async () => {
    const { heldState, dhcwStore, publish, moveTo, answer } = renderHeldPublish(
      { status: "unconfirmed" },
    )

    await publish()
    moveTo("cwm-aur")
    await answer()

    expect(heldState.writeHold.getSnapshot()?.request).toMatchObject({
      write: "publish",
      landed: false,
      tenantSlug: "dhcw",
    })
    expect(dhcwStore.getSnapshot().changes.get(roadmap.id)).toBe(CHANGES)
  })

  describe.each(LET_GO)("once %s while it is under way", (_letGo, discard) => {
    it.each<[string, PublishOutcome | AppError]>([
      ["published", { status: "published" }],
      ["lost", { status: "unconfirmed" }],
      [
        "not listed",
        {
          status: "not-listed",
          unlisted: {
            fields: [],
            tags: [{ en: "Carers", cy: "" }],
            organisationIds: [],
          },
        },
      ],
      ["failed", new AppError("network")],
      ["forbidden", new AppError("forbidden")],
    ])("changes nothing the person held, %s", async (_came, outcome) => {
      const { heldState, authClient, queryClient, dhcwStore, publish, answer } =
        renderHeldPublish(outcome)

      await publish()
      act(() => {
        discard(heldState)
      })
      const assignments = assignmentKeysFor("dhcw")
      queryClient.setQueryData(assignments, {
        assignments: [],
        assignableMembers: [],
      })
      await answer()

      expect(queryClient.getQueryState(assignments)?.isInvalidated).toBe(false)
      expect(
        authClient.mode === "api" && authClient.refreshSession,
      ).not.toHaveBeenCalled()

      const { changes, notices, publishing } = dhcwStore.getSnapshot()
      expect(changes.size).toBe(0)
      expect(notices.size).toBe(0)
      expect(publishing.size).toBe(0)
      expect(heldState.writeHold.getSnapshot()).toBeNull()
    })
  })

  it.each([
    ["saved", "a roadmap a co-lead unpublished", true, false, "save"],
    ["published", "a roadmap a co-lead published", false, true, "publish"],
  ] as const)(
    "says the changes were %s as the save answered, for %s since the page read it (STY-148 D1)",
    async (_said, _roadmap, readPublished, answeredPublic, action) => {
      const { dhcwStore, publish, answer } = renderHeldPublish(
        { status: "published", public: answeredPublic },
        readPublished,
      )

      await publish()
      await answer()

      expect(dhcwStore.getSnapshot().notices.get(roadmap.id)).toEqual({
        action,
        kind: "published",
      })
    },
  )

  it("holds a landed save after a co-lead unpublished, then releases it without settling edits at sign-out (DEF-015, STY-148 D1, STY-181)", async () => {
    const { queryClient, heldState, dhcwStore, publish, answer } =
      renderHeldPublish({ status: "published", public: false }, true)

    await publish()
    // The roadmap list, its read failing.
    await queryClient
      .query({
        queryKey: roadmapKeysFor("dhcw").list(),
        queryFn: () => Promise.reject(new AppError("network")),
        retry: false,
      })
      .catch(() => undefined)
    await answer()

    expect(heldState.writeHold.getSnapshot()?.request).toMatchObject({
      write: "save",
      landed: true,
    })

    // Releasing the hold at sign-out must not settle the next person's edit.
    await act(async () => {
      heldState.discard("sign-out")
      dhcwStore.update(roadmap.id, () => CHANGES)
      await Promise.resolve() // Let the released hold settle.
    })
    expect(dhcwStore.getSnapshot().changes.get(roadmap.id)).toBe(CHANGES)
    expect(dhcwStore.getSnapshot().notices.size).toBe(0)
  })

  it("bases an edit made while it ran on the tags read back, each with its ID, for the next publish (STY-149)", async () => {
    const PATIENTS = "0190f1c2-0000-7000-8000-000000000001"
    const CARERS = "0190f1c2-0000-7000-8000-000000000003"
    const booking = createTestRoadmapItem("Online booking", {
      id: "0190f1c2-0000-7000-8000-0000000000aa",
      tags: [{ id: PATIENTS, en: "Patients", cy: "" }],
    })
    const repository = createInMemoryRoadmapRepository([roadmap], {
      [roadmap.id]: [booking],
    })
    const { held, release, released } = holdCall(() => {
      // The save lands, Carers added to the tenant's list.
      repository.coLead((_roadmaps, itemsOf) => {
        const [stored] = itemsOf(roadmap.id)
        if (stored) {
          stored.tags = [
            { id: PATIENTS, en: "Patients", cy: "" },
            { id: CARERS, en: "Carers", cy: "" },
          ]
        }
      })
      return Promise.resolve<PublishOutcome>({ status: "published" })
    })
    vi.spyOn(repository, "publishRoadmapChanges").mockImplementation(held)
    const { result } = renderHookWithProviders(
      () => ({
        items: useRoadmapItems(roadmap.id),
        publish: usePublish(roadmap),
        store: usePendingChangesStore(),
      }),
      {
        authMode: "api",
        authState: apiConnected(both),
        repository,
        scope: () => "dhcw",
      },
    )
    await waitFor(() => {
      expect(result.current.items.data).toBeDefined()
    })
    const { store } = result.current
    act(() => {
      store.update(roadmap.id, (changes) =>
        editItem(changes, undefined, booking, 0, {
          tags: "Patients, Carers",
        }),
      )
    })
    let publishing: Promise<void> = Promise.resolve()
    act(() => {
      publishing = result.current.publish()
    })
    await waitFor(() => {
      expect(held).toHaveBeenCalledOnce()
    })
    act(() => {
      store.update(roadmap.id, (changes) =>
        editItem(changes, changes.items[0], booking, 0, {
          tags: "Patients, Staff",
        }),
      )
    })

    await act(async () => {
      release()
      await released
      await publishing
    })

    const [entry] = store.getSnapshot().changes.get(roadmap.id)?.items ?? []
    expect(entry?.fields.tags).toEqual({
      base: "Patients, Carers",
      value: "Patients, Staff",
    })
    expect(entry?.item.tags.map(({ id }) => id)).toEqual([PATIENTS, CARERS])
  })

  it("names choices no longer listed by the lists as they were when it began, keeping every change", async () => {
    const { queryClient, dhcwStore, publish, answer } = renderHeldPublish({
      status: "not-listed",
      unlisted: {
        fields: [{ field: "familyId", id: MEDICINES_AND_DIAGNOSTICS.id }],
        tags: [],
        organisationIds: [],
      },
    })
    const families = roadmapKeysFor("dhcw").families()
    queryClient.setQueryData<readonly Family[]>(families, TEST_FAMILIES)

    await publish()
    // Read again while it is under way, the family retired.
    queryClient.setQueryData<readonly Family[]>(families, [])
    await answer()

    expect(dhcwStore.getSnapshot().notices.get(roadmap.id)).toEqual({
      action: "publish",
      kind: "not-listed",
      unlisted: [{ list: "family", names: [MEDICINES_AND_DIAGNOSTICS.name] }],
    })
    expect(dhcwStore.getSnapshot().changes.get(roadmap.id)).toBe(CHANGES)
  })
})

describe("usePublish via ScratchSyncController in API mode (STY-186 D9, D18)", () => {
  const VERSION_1 = "0190f1c2-0000-7000-8000-0000000000b1"
  const T1 = Date.parse("2026-12-18T10:00:00.000Z")

  async function renderControllerPublish(
    published = true,
    options?: {
      readonly onSaved?: (() => void) | undefined
      readonly observeList?: boolean | undefined
    },
  ) {
    const scratchDouble = createControlledScratchRepository()
    const repository = createInMemoryRoadmapRepository([
      { ...roadmap, published },
    ])
    const repoPublishSpy = vi.spyOn(repository, "publishRoadmapChanges")
    interface SubjectResult {
      readonly roadmaps: ReturnType<typeof useRoadmaps> | undefined
      readonly publish: ReturnType<typeof usePublish>
      readonly store: ReturnType<typeof usePendingChangesStore>
    }
    const useWithList = (): SubjectResult => ({
      roadmaps: useRoadmaps(),
      publish: usePublish({ ...roadmap, published }, options),
      store: usePendingChangesStore(),
    })
    const useWithoutList = (): SubjectResult => ({
      roadmaps: undefined,
      publish: usePublish({ ...roadmap, published }, options),
      store: usePendingChangesStore(),
    })
    const rendered = renderHookWithProviders(
      options?.observeList ? useWithList : useWithoutList,
      {
        authMode: "api",
        authState: apiConnected(both),
        repository,
        scratchRepositoryFor: (tenant) =>
          tenant === "dhcw" ? scratchDouble.repository : null,
        scope: () => "dhcw",
      },
    )
    if (options?.observeList) {
      await waitFor(() => {
        expect(rendered.result.current.roadmaps?.data).toBeDefined()
      })
    }
    const controller = rendered.heldState.scratchSync.controllerFor(
      "dhcw",
      roadmap.id,
    )
    if (!controller) throw new Error("Expected scratch sync controller")
    const hydrating = controller.hydrate({ ...roadmap, published }, [])
    scratchDouble.reads[0]?.control.resolve({ status: "absent" })
    await hydrating

    act(() => {
      rendered.result.current.store.update(roadmap.id, () => CHANGES)
    })
    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(1)
    })
    scratchDouble.writes[0]?.control.resolve(written(VERSION_1, T1))
    await waitFor(() => {
      expect(controller.getSnapshot().phase).toBe("synced")
      expect(controller.getSnapshot().version).toBe(VERSION_1)
    })
    return {
      ...rendered,
      scratchDouble,
      repository,
      repoPublishSpy,
      controller,
    }
  }

  const SNAP_PUBLISHED = "0190f1c2-0000-7000-8000-0000000000s1"
  const SNAP_SAVED = "0190f1c2-0000-7000-8000-0000000000s2"

  it("routes Save through ScratchSyncController.saveDraft with optional note and pins Publish now without auto-publishing (STY-187 S1, D6–D10)", async () => {
    const { result, scratchDouble, repoPublishSpy, controller } =
      await renderControllerPublish(true)

    let saving: Promise<void> = Promise.resolve()
    act(() => {
      saving = result.current.publish(undefined, "Clarified outpatient copy")
    })
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })
    expect(scratchDouble.draftSaves[0]?.input).toMatchObject({
      scratchVersion: VERSION_1,
      note: "Clarified outpatient copy",
    })
    expect(scratchDouble.saveAndPublishes).toHaveLength(0)

    const savedRoadmap = {
      ...roadmap,
      published: true,
      draftStatus: {
        latestSnapshotId: SNAP_SAVED,
        publication: {
          snapshotId: SNAP_PUBLISHED,
          publishedAt: "2026-12-10T09:00:00Z",
        },
        hasUnpublishedChanges: true,
      },
    }
    await act(async () => {
      scratchDouble.draftSaves[0]?.control.resolve(saved(savedRoadmap))
      await saving
    })

    expect(repoPublishSpy).not.toHaveBeenCalled()
    expect(result.current.store.getSnapshot().changes.has(roadmap.id)).toBe(
      false,
    )
    expect(result.current.store.getSnapshot().notices.get(roadmap.id)).toEqual({
      action: "draft",
      kind: "published",
      pinnedPublish: {
        snapshotId: SNAP_SAVED,
        expectedPublishedSnapshotId: SNAP_PUBLISHED,
      },
    })
    expect(controller.getSnapshot().version).toBeNull()
  })

  it("omits pinnedPublish on replayed answers or when the saved snapshot is already published (STY-187 D9)", async () => {
    const { result, scratchDouble } = await renderControllerPublish(true)

    let saving: Promise<void> = Promise.resolve()
    act(() => {
      saving = result.current.publish()
    })
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })
    await act(async () => {
      scratchDouble.draftSaves[0]?.control.resolve(
        saved(
          {
            ...roadmap,
            published: true,
            draftStatus: {
              latestSnapshotId: SNAP_SAVED,
              publication: {
                snapshotId: SNAP_PUBLISHED,
                publishedAt: "2026-12-10T09:00:00Z",
              },
              hasUnpublishedChanges: true,
            },
          },
          { replayed: true },
        ),
      )
      await saving
    })

    expect(result.current.store.getSnapshot().notices.get(roadmap.id)).toEqual({
      action: "draft",
      kind: "published",
    })

    // Converged save matching the already-published snapshot also omits pinnedPublish.
    act(() => {
      result.current.store.update(roadmap.id, () => CHANGES)
    })
    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(2)
    })
    scratchDouble.writes[1]?.control.resolve(
      written("0190f1c2-0000-7000-8000-0000000000b9", T1 + 500),
    )
    await waitFor(() => {
      expect(result.current.store.getSnapshot().changes.has(roadmap.id)).toBe(
        true,
      )
    })
    let secondSave: Promise<void> = Promise.resolve()
    act(() => {
      secondSave = result.current.publish()
    })
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(2)
    })
    await act(async () => {
      scratchDouble.draftSaves[1]?.control.resolve(
        saved({
          ...roadmap,
          published: true,
          draftStatus: {
            latestSnapshotId: SNAP_PUBLISHED,
            publication: {
              snapshotId: SNAP_PUBLISHED,
              publishedAt: "2026-12-10T09:00:00Z",
            },
            hasUnpublishedChanges: false,
          },
        }),
      )
      await secondSave
    })

    expect(result.current.store.getSnapshot().notices.get(roadmap.id)).toEqual({
      action: "draft",
      kind: "published",
    })
  })

  it("pins Publish now when a save converges against an unpublished co-lead draft (STY-187 D9)", async () => {
    const CO_LEAD_UNPUBLISHED = "0190f1c2-0000-7000-8000-0000000000s3"
    const { result, scratchDouble } = await renderControllerPublish(true)

    let saving: Promise<void> = Promise.resolve()
    act(() => {
      saving = result.current.publish()
    })
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })
    await act(async () => {
      // Converged save: server deleted the scratch without minting a new snapshot,
      // returning the co-lead's unpublished latestSnapshotId ahead of publication.
      scratchDouble.draftSaves[0]?.control.resolve(
        saved({
          ...roadmap,
          published: true,
          draftStatus: {
            latestSnapshotId: CO_LEAD_UNPUBLISHED,
            publication: {
              snapshotId: SNAP_PUBLISHED,
              publishedAt: "2026-12-10T09:00:00Z",
            },
            hasUnpublishedChanges: true,
          },
        }),
      )
      await saving
    })

    expect(result.current.store.getSnapshot().notices.get(roadmap.id)).toEqual({
      action: "draft",
      kind: "published",
      pinnedPublish: {
        snapshotId: CO_LEAD_UNPUBLISHED,
        expectedPublishedSnapshotId: SNAP_PUBLISHED,
      },
    })
  })

  it("passes today for Mark as updated today without placing note in PUT scratch, shows co-lead text on refused conflict, and drops missing items", async () => {
    const booking = createTestRoadmapItem("Online booking", {
      id: "0190f1c2-0000-7000-8000-0000000000a1",
    })
    const { result, scratchDouble, queryClient } =
      await renderControllerPublish(true)
    const dhcwList = roadmapKeysFor("dhcw").list()
    queryClient.setQueryData(dhcwList, [roadmap])

    let saving: Promise<void> = Promise.resolve()
    act(() => {
      saving = result.current.publish("2026-12-18", "Note kept for retry")
    })
    // Transient lastUpdated triggers a PUT before POST .../save, never carrying note.
    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(2)
    })
    expect(
      scratchDouble.writes[1]?.input.changes.roadmap.lastUpdated,
    ).toMatchObject({ value: "2026-12-18", overwrite: true })
    expect(JSON.stringify(scratchDouble.writes[1]?.input)).not.toContain(
      "Note kept for retry",
    )
    scratchDouble.writes[1]?.control.resolve(
      written("0190f1c2-0000-7000-8000-0000000000b2", T1 + 1000),
    )

    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })
    expect(scratchDouble.draftSaves[0]?.input.note).toBe("Note kept for retry")
    await act(async () => {
      scratchDouble.draftSaves[0]?.control.resolve({
        status: "refused",
        conflicts: [
          {
            subject: "roadmap",
            field: "title",
            base: "Product A roadmap",
            pending: "Product A",
            current: "Co-lead title",
          },
        ],
        missingItems: [
          {
            item: booking,
            position: 0,
            fields: { title: { base: "Online booking", value: "Edited" } },
          },
        ],
      })
      await saving
    })

    expect(result.current.store.getSnapshot().notices.get(roadmap.id)).toEqual({
      action: "draft",
      kind: "refused",
      conflicts: [
        {
          subject: "roadmap",
          field: "title",
          base: "Product A roadmap",
          pending: "Product A",
          current: "Co-lead title",
        },
      ],
      removed: [{ item: booking, position: 0 }],
    })
  })

  it("defers settlement on WriteHold with draft label when read-back fails after Save and restores pinnedPublish on hold release", async () => {
    const { result, scratchDouble, queryClient, heldState } =
      await renderControllerPublish(true)

    let saving: Promise<void> = Promise.resolve()
    act(() => {
      saving = result.current.publish()
    })
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })
    // Seed a failing list read in the query cache so readBackAfterWrite reports false.
    await queryClient
      .query({
        queryKey: roadmapKeysFor("dhcw").list(),
        queryFn: () => Promise.reject(new AppError("network")),
        retry: false,
      })
      .catch(() => undefined)

    await act(async () => {
      scratchDouble.draftSaves[0]?.control.resolve(
        saved({
          ...roadmap,
          published: true,
          draftStatus: {
            latestSnapshotId: SNAP_SAVED,
            publication: {
              snapshotId: SNAP_PUBLISHED,
              publishedAt: "2026-12-10T09:00:00Z",
            },
            hasUnpublishedChanges: true,
          },
        }),
      )
      await saving
    })

    expect(heldState.writeHold.getSnapshot()?.request).toMatchObject({
      write: "draft",
      landed: true,
    })
    expect(result.current.store.getSnapshot().changes.has(roadmap.id)).toBe(
      true,
    )
    expect(result.current.store.getSnapshot().notices.size).toBe(0)

    await act(async () => {
      heldState.writeHold.release(
        heldState.writeHold.getSnapshot()?.writes ?? 0,
      )
      await Promise.resolve()
    })

    expect(result.current.store.getSnapshot().changes.has(roadmap.id)).toBe(
      false,
    )
    expect(result.current.store.getSnapshot().notices.get(roadmap.id)).toEqual({
      action: "draft",
      kind: "published",
      pinnedPublish: {
        snapshotId: SNAP_SAVED,
        expectedPublishedSnapshotId: SNAP_PUBLISHED,
      },
    })
  })

  it("runs STY-181 access recheck on 403 without duplicating a generic failure notice", async () => {
    const { result, scratchDouble, queryClient, authClient, controller } =
      await renderControllerPublish(true)
    const assignmentsKey = assignmentKeysFor("dhcw")
    queryClient.setQueryData(assignmentsKey, {
      assignments: [],
      assignableMembers: [],
    })

    let saving: Promise<void> = Promise.resolve()
    act(() => {
      saving = result.current.publish()
    })
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })

    await act(async () => {
      scratchDouble.draftSaves[0]?.control.reject(new AppError("forbidden"))
      await saving
    })

    expect(controller.getSnapshot().phase).toBe("forbidden")
    expect(queryClient.getQueryState(assignmentsKey)?.isInvalidated).toBe(true)
    expect(
      authClient.mode === "api" && authClient.refreshSession,
    ).toHaveBeenCalledOnce()
    // 1A4 controller alert carries the recovery message; no duplicate PublishOutcomeNotice.
    expect(result.current.store.getSnapshot().notices.size).toBe(0)
  })

  it("saves and publishes atomically via POST .../save-and-publish, patches the list to 3A1, clears inputs and shows the 2B4 notice (STY-217)", async () => {
    const onSaved = vi.fn()
    const { result, scratchDouble, queryClient } =
      await renderControllerPublish(false, { onSaved })
    queryClient.setQueryData(roadmapKeysFor("dhcw").list(), [
      { ...roadmap, published: false },
    ])

    let saving: Promise<void> = Promise.resolve()
    act(() => {
      saving = result.current.publish(
        "2026-12-18",
        "Public Q1 release",
        "save-and-publish",
      )
    })

    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(2)
    })
    scratchDouble.writes[1]?.control.resolve(
      written("0190f1c2-0000-7000-8000-0000000000b9", T1 + 1000),
    )

    await waitFor(() => {
      expect(scratchDouble.saveAndPublishes).toHaveLength(1)
    })
    expect(scratchDouble.draftSaves).toHaveLength(0)
    expect(scratchDouble.saveAndPublishes[0]?.input).toMatchObject({
      note: "Public Q1 release",
    })

    const freshPublished = createTestRoadmap("producta", "Product A", {
      itemsLocation: roadmap.itemsLocation,
      published: true,
      canEdit: true,
      canPublish: true,
      draftStatus: {
        latestSnapshotId: SNAP_SAVED,
        publication: {
          snapshotId: SNAP_SAVED,
          publishedAt: "2026-12-18T11:00:00Z",
        },
        hasUnpublishedChanges: false,
      },
    })
    await act(async () => {
      scratchDouble.saveAndPublishes[0]?.control.resolve(saved(freshPublished))
      await saving
    })

    expect(onSaved).toHaveBeenCalledOnce()
    expect(queryClient.getQueryData(roadmapKeysFor("dhcw").list())).toEqual([
      freshPublished,
    ])
    expect(result.current.store.getSnapshot().notices.get(roadmap.id)).toEqual({
      action: "draft",
      kind: "published",
      savedAndPublished: true,
    })
  })

  it("fails closed with zero HTTP calls when save-and-publish is invoked without canPublish (ADR-019, STY-217)", async () => {
    const nonPublisher = createTestRoadmap("producta", "Product A roadmap", {
      published: false,
      canEdit: true,
      canPublish: false,
    })
    const scratchDouble = createControlledScratchRepository()
    const repository = createInMemoryRoadmapRepository([nonPublisher])
    const rendered = renderHookWithProviders(
      () => ({
        publish: usePublish(nonPublisher),
        store: usePendingChangesStore(),
        items: useRoadmapItems(nonPublisher.id),
      }),
      {
        authMode: "api",
        authState: apiConnected(both),
        repository,
        scratchRepositoryFor: () => scratchDouble.repository,
        scope: () => "dhcw",
      },
    )
    const controller = rendered.heldState.scratchSync.controllerFor(
      "dhcw",
      nonPublisher.id,
    )
    if (!controller) throw new Error("Expected scratch sync controller")
    const hydrating = controller.hydrate(nonPublisher, [])
    scratchDouble.reads[0]?.control.resolve({ status: "absent" })
    await hydrating
    act(() => {
      rendered.result.current.store.update(nonPublisher.id, () => CHANGES)
    })
    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(1)
    })
    scratchDouble.writes[0]?.control.resolve(
      written("0190f1c2-0000-7000-8000-0000000000b1", T1),
    )
    await waitFor(() => {
      expect(controller.getSnapshot().phase).toBe("synced")
    })

    await act(async () => {
      await rendered.result.current.publish(
        undefined,
        "Blocked",
        "save-and-publish",
      )
    })

    expect(scratchDouble.saveAndPublishes).toHaveLength(0)
    expect(scratchDouble.draftSaves).toHaveLength(0)
    expect(rendered.result.current.store.getSnapshot().notices.size).toBe(0)
  })

  it("holds WriteHold with write='published' on save-and-publish read-back failure and emits 2B4 on release (STY-217)", async () => {
    const onSaved = vi.fn()
    const { result, scratchDouble, queryClient, heldState } =
      await renderControllerPublish(false, { onSaved })

    let saving: Promise<void> = Promise.resolve()
    act(() => {
      saving = result.current.publish(undefined, null, "save-and-publish")
    })
    await waitFor(() => {
      expect(scratchDouble.saveAndPublishes).toHaveLength(1)
    })
    await queryClient
      .query({
        queryKey: roadmapKeysFor("dhcw").list(),
        queryFn: () => Promise.reject(new AppError("network")),
        retry: false,
      })
      .catch(() => undefined)

    await act(async () => {
      scratchDouble.saveAndPublishes[0]?.control.resolve(
        saved({
          ...roadmap,
          published: true,
          draftStatus: {
            latestSnapshotId: SNAP_SAVED,
            publication: {
              snapshotId: SNAP_SAVED,
              publishedAt: "2026-12-18T11:00:00Z",
            },
            hasUnpublishedChanges: false,
          },
        }),
      )
      await saving
    })

    expect(heldState.writeHold.getSnapshot()?.request).toMatchObject({
      write: "published",
      landed: true,
    })
    expect(onSaved).not.toHaveBeenCalled()

    await act(async () => {
      heldState.writeHold.release(
        heldState.writeHold.getSnapshot()?.writes ?? 0,
      )
      await Promise.resolve()
    })

    expect(onSaved).toHaveBeenCalledOnce()
    expect(result.current.store.getSnapshot().notices.get(roadmap.id)).toEqual({
      action: "draft",
      kind: "published",
      savedAndPublished: true,
    })
  })

  it("emits snapshot-unreadable and publish-only forbidden failure notices on save-and-publish (STY-217)", async () => {
    const { result, scratchDouble, repository } =
      await renderControllerPublish(true)

    let first: Promise<void> = Promise.resolve()
    act(() => {
      first = result.current.publish(undefined, null, "save-and-publish")
    })
    await waitFor(() => {
      expect(scratchDouble.saveAndPublishes).toHaveLength(1)
    })
    await act(async () => {
      scratchDouble.saveAndPublishes[0]?.control.resolve({
        status: "snapshot-unreadable",
      })
      await first
    })
    expect(result.current.store.getSnapshot().notices.get(roadmap.id)).toEqual({
      action: "draft",
      kind: "snapshot-unreadable",
    })

    repository.coLead((roadmaps) => {
      const target = roadmaps.find((each) => each.id === roadmap.id)
      if (target) target.canPublish = false
    })
    let second: Promise<void> = Promise.resolve()
    act(() => {
      second = result.current.publish(undefined, null, "save-and-publish")
    })
    await waitFor(() => {
      expect(scratchDouble.saveAndPublishes).toHaveLength(2)
    })
    await act(async () => {
      scratchDouble.saveAndPublishes[1]?.control.reject(
        new AppError("forbidden", { status: 403 }),
      )
      await second
    })
    expect(result.current.store.getSnapshot().notices.get(roadmap.id)).toEqual({
      action: "draft",
      kind: "failed",
      error: "forbidden",
      savedAndPublished: true,
    })
  })

  it("warns that nothing was published and pins Publish now… when save-and-publish recovers an earlier 502 save-draft (STY-217)", async () => {
    const onSaved = vi.fn()
    const { result, scratchDouble, repository } = await renderControllerPublish(
      true,
      { onSaved, observeList: true },
    )

    // 1. Initial save-draft commits on the server, returns 502, and read-back also fails so
    //    the pending edits stay visible for retry.
    const listSpy = vi
      .spyOn(repository, "listRoadmaps")
      .mockRejectedValue(new AppError("network", { status: 502 }))
    let first: Promise<void> = Promise.resolve()
    act(() => {
      first = result.current.publish(undefined, "Draft note", "save-draft")
    })
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })
    await act(async () => {
      scratchDouble.draftSaves[0]?.control.reject(
        new AppError("network", { status: 502 }),
      )
      await first
    })
    expect(result.current.store.getSnapshot().changes.has(roadmap.id)).toBe(
      true,
    )

    // 2. Connectivity returns; server now holds the saved unpublished draft snapshot.
    const savedUnpublished = createTestRoadmap("producta", "Updated", {
      itemsLocation: roadmap.itemsLocation,
      published: true,
      canEdit: true,
      canPublish: true,
      draftStatus: {
        latestSnapshotId: SNAP_SAVED,
        publication: {
          snapshotId: SNAP_PUBLISHED,
          publishedAt: "2026-12-17T09:00:00Z",
        },
        hasUnpublishedChanges: true,
      },
    })
    listSpy.mockResolvedValue([savedUnpublished])

    // 3. Lead retries through Save and publish: controller discovers scratch is absent
    //    (consumed by earlier save-draft), settles edits, and returns already-saved.
    let second: Promise<void> = Promise.resolve()
    act(() => {
      second = result.current.publish(
        undefined,
        "Draft note",
        "save-and-publish",
      )
    })
    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(2)
    })
    await act(async () => {
      scratchDouble.reads[1]?.control.resolve({ status: "absent" })
      await second
    })

    expect(scratchDouble.saveAndPublishes).toHaveLength(0)
    expect(onSaved).toHaveBeenCalledOnce()
    expect(result.current.store.getSnapshot().notices.get(roadmap.id)).toEqual({
      action: "draft",
      kind: "published",
      notPublished: true,
      pinnedPublish: {
        snapshotId: SNAP_SAVED,
        expectedPublishedSnapshotId: SNAP_PUBLISHED,
      },
    })
    listSpy.mockRestore()
  })
})
