import { onlineManager } from "@tanstack/react-query"
import { act, waitFor } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import {
  organisationInputOf,
  organisationOf,
} from "@/domain/roadmap/organisation-changes"
import {
  MEDICINES_AND_DIAGNOSTICS,
  TESTS_SCANS_AND_RESULTS,
} from "@/domain/roadmap/testing/test-lists"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { holdCall } from "../testing/held-call"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { LET_GO } from "../testing/let-go"
import { snapshotKeysFor } from "./snapshot-queries"
import {
  useAddCategory,
  useChangeCategory,
  useReinstateCategory,
  useRetireCategory,
} from "./use-category-changes"
import { useAddFamily, useChangeFamily } from "./use-family-changes"
import {
  useAddOrganisation,
  useChangeOrganisation,
  useReinstateOrganisation,
  useRetireOrganisation,
} from "./use-organisation-changes"

const [dhcw] = createTestApiSession().memberships
if (!dhcw) throw new Error("No DHCW membership")
const both = createTestApiSession({
  memberships: [dhcw, { ...dhcw, tenantSlug: "cwm-aur" }],
})

const ORGANISATION = organisationOf("dental", {
  name: { en: "Dental Wales", cy: "" },
  shortName: { en: "Dental", cy: "" },
  abbreviation: { en: "", cy: "" },
  national: false,
})

/**
 * Each list write, its repository call, a hook that starts it, what a hold reads, and
 * whether it marks the tenant's cached snapshots stale.
 */
const WRITES = [
  [
    "a family's addition",
    "addFamily",
    () => {
      const { mutate } = useAddFamily()
      return () => {
        mutate({ name: { en: "Dental", cy: "" }, colour: "#00796b" })
      }
    },
    { write: "family", reads: ["families", "roadmaps"] },
    "leaves",
  ],
  [
    "a family's change",
    "changeFamily",
    () => {
      const { mutate } = useChangeFamily()
      return () => {
        mutate({
          family: MEDICINES_AND_DIAGNOSTICS,
          changes: { colour: "#00796b" },
          members: [],
        })
      }
    },
    { write: "family", reads: ["families", "roadmaps"] },
    "marks",
  ],
  [
    "a category's addition",
    "addCategory",
    () => {
      const { mutate } = useAddCategory()
      return () => {
        mutate({ en: "Dental", cy: "" })
      }
    },
    { write: "category", reads: ["categories"] },
    "leaves",
  ],
  [
    "a category's change",
    "changeCategory",
    () => {
      const { mutate } = useChangeCategory()
      return () => {
        mutate({
          category: TESTS_SCANS_AND_RESULTS,
          name: { en: "Tests", cy: "" },
        })
      }
    },
    { write: "category", reads: ["categories", "roadmaps"] },
    "marks",
  ],
  [
    "an organisation's addition",
    "addOrganisation",
    () => {
      const { mutate } = useAddOrganisation()
      return () => {
        mutate({
          name: { en: "Dental Wales", cy: "" },
          shortName: { en: "Dental", cy: "" },
          abbreviation: { en: "", cy: "" },
          national: false,
        })
      }
    },
    { write: "organisation", reads: ["organisations"] },
    "marks",
  ],
  [
    "an organisation's change",
    "changeOrganisation",
    () => {
      const { mutate } = useChangeOrganisation()
      return () => {
        mutate({
          organisation: ORGANISATION,
          input: { ...organisationInputOf(ORGANISATION), national: true },
        })
      }
    },
    { write: "organisation", reads: ["organisations"] },
    "marks",
  ],
  [
    "a category's retirement",
    "retireCategory",
    () => {
      const { mutate } = useRetireCategory()
      return () => {
        mutate(TESTS_SCANS_AND_RESULTS)
      }
    },
    { write: "category", reads: ["categories"] },
    "leaves",
  ],
  [
    "a category's reinstatement",
    "reinstateCategory",
    () => {
      const { mutate } = useReinstateCategory()
      return () => {
        mutate(TESTS_SCANS_AND_RESULTS)
      }
    },
    { write: "category", reads: ["categories"] },
    "leaves",
  ],
  [
    "an organisation's retirement",
    "retireOrganisation",
    () => {
      const { mutate } = useRetireOrganisation()
      return () => {
        mutate(ORGANISATION)
      }
    },
    { write: "organisation", reads: ["organisations"] },
    "leaves",
  ],
  [
    "an organisation's reinstatement",
    "reinstateOrganisation",
    () => {
      const { mutate } = useReinstateOrganisation()
      return () => {
        mutate(ORGANISATION)
      }
    },
    { write: "organisation", reads: ["organisations"] },
    "leaves",
  ],
] as const

/**
 * `useWrite` in the tab's scope, which a test moves with `moveTo`, its `call` held open
 * until `answer()`, then answered as lost.
 */
function renderHeldWrite(
  call: (typeof WRITES)[number][1],
  useWrite: (typeof WRITES)[number][2],
) {
  const { held, release, released } = holdCall(() =>
    Promise.resolve({ status: "unconfirmed" as const }),
  )
  // The call is on whichever of the two its list is written through.
  const base = createInMemoryRoadmapRepository()
  const repository = { ...base, [call]: held }
  const listsAdmin = { ...base.listsAdmin, [call]: held }
  const scope = { current: "dhcw" }
  const rendered = renderHookWithProviders(useWrite, {
    authMode: "api",
    authState: apiConnected(both),
    repository,
    listsAdminRepositoryFor: () => listsAdmin,
    scope: () => scope.current,
  })
  /** Starts the write, and waits for it to be sent. */
  const write = async () => {
    act(() => {
      rendered.result.current()
    })
    await waitFor(() => {
      expect(held).toHaveBeenCalledOnce()
    })
  }
  const moveTo = (tenantSlug: string) => {
    scope.current = tenantSlug
    rendered.rerender()
  }
  /** Answers the write, and waits for it to settle. */
  const answer = async () => {
    await act(async () => {
      release()
      await released
    })
    await waitFor(() => {
      expect(rendered.queryClient.isMutating()).toBe(0)
    })
  }
  return { ...rendered, write, moveTo, answer }
}

describe("a write to a shared list (STY-134 S3, STY-245 S3, STY-246 S1)", () => {
  it.each(WRITES)(
    "holds %s's lost answer for the tenant it was made in, though the hook has moved to another since",
    async (_name, call, useWrite, held) => {
      const { heldState, write, moveTo, answer } = renderHeldWrite(
        call,
        useWrite,
      )

      await write()
      moveTo("cwm-aur")
      await answer()

      expect(heldState.writeHold.getSnapshot()?.request).toMatchObject({
        ...held,
        tenantSlug: "dhcw",
      })
    },
  )

  // The rest is `useListWriteOptions`' alone, whichever the write.
  const [, call, useWrite] = WRITES[3]

  it("is sent at once when made offline, holding the app for its lost answer (CHO-143 S3)", async () => {
    const { heldState, write, answer } = renderHeldWrite(call, useWrite)

    onlineManager.setOnline(false)
    try {
      await write()
      await answer()
    } finally {
      onlineManager.setOnline(true)
    }

    expect(heldState.writeHold.getSnapshot()?.request.landed).toBe(false)
  })

  it.each(LET_GO)(
    "holds nothing for its lost answer once %s while it is under way",
    async (_letGo, discard) => {
      const { heldState, write, answer } = renderHeldWrite(call, useWrite)

      await write()
      act(() => {
        discard(heldState)
      })
      await answer()

      expect(heldState.writeHold.getSnapshot()).toBeNull()
    },
  )
})

describe("the snapshots a list write marks (STY-274, STY-245 D12, STY-246 D14, STY-275, STY-247 D12)", () => {
  const detail = (tenantSlug: string) =>
    snapshotKeysFor("a-person", tenantSlug).detail("producta", "a-snapshot")

  it.each(WRITES.filter(([, , , , snapshots]) => snapshots === "marks"))(
    "are marked stale by %s, those cached for the tenant it was made in, whoever read them, asking for none",
    async (_name, call, useWrite) => {
      const { queryClient, write, moveTo, answer } = renderHeldWrite(
        call,
        useWrite,
      )
      for (const slug of ["dhcw", "cwm-aur"]) {
        queryClient.setQueryData(detail(slug), { status: "not-found" })
      }

      await write()
      moveTo("cwm-aur")
      await answer()

      expect(queryClient.getQueryState(detail("dhcw"))).toMatchObject({
        isInvalidated: true,
        fetchStatus: "idle",
      })
      expect(queryClient.getQueryState(detail("cwm-aur"))?.isInvalidated).toBe(
        false,
      )
    },
  )

  it.each(WRITES.filter(([, , , , snapshots]) => snapshots === "leaves"))(
    "are left alone by %s, which changes none",
    async (_name, call, useWrite) => {
      const { queryClient, write, answer } = renderHeldWrite(call, useWrite)
      queryClient.setQueryData(detail("dhcw"), { status: "not-found" })

      await write()
      await answer()

      expect(queryClient.getQueryState(detail("dhcw"))?.isInvalidated).toBe(
        false,
      )
    },
  )
})
