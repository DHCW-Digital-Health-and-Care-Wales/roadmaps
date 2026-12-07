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
import { AppError } from "@/lib/errors"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { roadmapKeysFor } from "../hooks/roadmap-queries"
import { holdCall } from "../testing/held-call"
import { LET_GO } from "../testing/let-go"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import type { HeldState } from "./held-state"
import { usePendingChangesStore } from "./pending-changes-context"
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

  it.each([
    [
      "its tenant is let go of",
      (heldState: HeldState) => {
        heldState.writeHold.discardTenant("dhcw")
      },
    ],
    [
      "the session ends",
      (heldState: HeldState) => {
        heldState.writeHold.discardAll()
      },
    ],
  ])(
    "holds nothing for a lost answer once %s while it is under way",
    async (_name, letGo) => {
      const { heldState, publish, answer } = renderHeldPublish({
        status: "unconfirmed",
      })

      await publish()
      act(() => {
        letGo(heldState)
      })
      await answer()

      expect(heldState.writeHold.getSnapshot()).toBeNull()
    },
  )

  describe.each(LET_GO)("once %s while it is under way", (_letGo, discard) => {
    it.each<[string, PublishOutcome | AppError]>([
      ["published", { status: "published" }],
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
    ])("changes nothing the person held, %s", async (_came, outcome) => {
      const { heldState, dhcwStore, publish, answer } =
        renderHeldPublish(outcome)

      await publish()
      act(() => {
        discard(heldState)
      })
      await answer()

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

  it("holds a save that landed but can't be read back as the save answered, for a roadmap a co-lead unpublished (DEF-015, STY-148 D1)", async () => {
    const { queryClient, heldState, publish, answer } = renderHeldPublish(
      { status: "published", public: false },
      true,
    )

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
