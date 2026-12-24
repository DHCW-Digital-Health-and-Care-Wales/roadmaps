import { onlineManager } from "@tanstack/react-query"
import { act, waitFor } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { RoadmapRepository } from "@/domain/roadmap/roadmap-repository"
import { MEDICINES_AND_DIAGNOSTICS } from "@/domain/roadmap/testing/test-lists"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { holdCall } from "../testing/held-call"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { LET_GO } from "../testing/let-go"
import { snapshotKeysFor } from "./snapshot-queries"
import { useAddFamily, useChangeFamily } from "./use-family-changes"

const [dhcw] = createTestApiSession().memberships
if (!dhcw) throw new Error("No DHCW membership")
const both = createTestApiSession({
  memberships: [dhcw, { ...dhcw, tenantSlug: "cwm-aur" }],
})

/** Each family write, its repository call, and a hook that starts it. */
const WRITES = [
  [
    "an addition",
    "addFamily",
    () => {
      const { mutate } = useAddFamily()
      return () => {
        mutate({ name: { en: "Dental", cy: "" }, colour: "#00796b" })
      }
    },
  ],
  [
    "a change",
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
  const repository: RoadmapRepository = {
    ...createInMemoryRoadmapRepository(),
    [call]: held,
  }
  const scope = { current: "dhcw" }
  const rendered = renderHookWithProviders(useWrite, {
    authMode: "api",
    authState: apiConnected(both),
    repository,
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

describe("useAddFamily and useChangeFamily (STY-134 S3)", () => {
  it.each(WRITES)(
    "holds %s's lost answer for the tenant it was made in, though the hook has moved to another since",
    async (_name, call, useWrite) => {
      const { heldState, write, moveTo, answer } = renderHeldWrite(
        call,
        useWrite,
      )

      await write()
      moveTo("cwm-aur")
      await answer()

      expect(heldState.writeHold.getSnapshot()?.request.tenantSlug).toBe("dhcw")
    },
  )

  it.each(WRITES)(
    "sends %s made offline at once, holding the app for its lost answer (CHO-143 S3)",
    async (_name, call, useWrite) => {
      const { heldState, write, answer } = renderHeldWrite(call, useWrite)

      onlineManager.setOnline(false)
      try {
        await write()
        await answer()
      } finally {
        onlineManager.setOnline(true)
      }

      expect(heldState.writeHold.getSnapshot()?.request.landed).toBe(false)
    },
  )

  describe.each(LET_GO)("once %s while it is under way", (_letGo, discard) => {
    it.each(WRITES)(
      "holds nothing for %s's lost answer",
      async (_name, call, useWrite) => {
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
})

describe("useChangeFamily's snapshots (STY-274)", () => {
  it("marks those cached for the tenant it was made in stale, whoever read them, asking for none", async () => {
    const { queryClient, write, moveTo, answer } = renderHeldWrite(
      "changeFamily",
      WRITES[1][2],
    )
    const detail = (tenantSlug: string) =>
      snapshotKeysFor("a-person", tenantSlug).detail("producta", "a-snapshot")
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
  })
})
