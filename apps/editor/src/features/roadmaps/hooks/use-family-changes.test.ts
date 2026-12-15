import { waitFor } from "@testing-library/dom"
import { flushSync, tick } from "svelte"
import { describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { FamilyOutcome } from "@/domain/roadmap/family-changes"
import type { RoadmapRepository } from "@/domain/roadmap/roadmap-repository"
import { MEDICINES_AND_DIAGNOSTICS } from "@/domain/roadmap/testing/test-lists"
import { AppError } from "@/lib/errors"

import { holdCall } from "../testing/held-call"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { LET_GO } from "../testing/let-go"
import { renderRoadmapsHook } from "../testing/render-roadmaps-hook"
import { useAddFamily, useChangeFamily } from "./use-family-changes.svelte.ts"
import type { WriteCallbacks } from "./use-roadmap-write-scope.svelte.ts"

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
      const mutation = useAddFamily()
      return (callbacks?: WriteCallbacks<FamilyOutcome>) => {
        mutation.mutate({ name: "Dental", colour: "#00796b" }, callbacks)
      }
    },
  ],
  [
    "a change",
    "changeFamily",
    () => {
      const mutation = useChangeFamily()
      return (callbacks?: WriteCallbacks<FamilyOutcome>) => {
        mutation.mutate(
          {
            family: MEDICINES_AND_DIAGNOSTICS,
            changes: { colour: "#00796b" },
            members: [],
          },
          callbacks,
        )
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
  const rendered = renderRoadmapsHook(useWrite, {
    authMode: "api",
    authState: apiConnected(both),
    repository,
    scope: "dhcw",
  })
  /** Starts the write, and waits for it to be sent. */
  const write = async () => {
    flushSync(() => {
      rendered.result.current()
    })
    await waitFor(() => {
      expect(held).toHaveBeenCalledOnce()
    })
  }
  const moveTo = async (tenantSlug: string) => {
    await rendered.setScope(tenantSlug)
  }
  /** Answers the write, and waits for it to settle. */
  const answer = async () => {
    release()
    await released
    await tick()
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
      await moveTo("cwm-aur")
      await answer()

      expect(heldState.writeHold.getSnapshot()?.request.tenantSlug).toBe("dhcw")
    },
  )

  it.each(WRITES)(
    "binds %s's repository and scope synchronously before microtasks settle on an immediate tenant switch",
    async (_name, call, useWrite) => {
      const dhcwWrite = holdCall(() =>
        Promise.resolve({ status: "unconfirmed" as const }),
      )
      const cwmAurWrite = vi.fn()
      const dhcwRepo: RoadmapRepository = {
        ...createInMemoryRoadmapRepository(),
        [call]: dhcwWrite.held,
      }
      const cwmAurRepo: RoadmapRepository = {
        ...createInMemoryRoadmapRepository(),
        [call]: cwmAurWrite,
      }
      const rendered = renderRoadmapsHook(useWrite, {
        authMode: "api",
        authState: apiConnected(both),
        repositoryFor: (tenantSlug) =>
          tenantSlug === "cwm-aur" ? cwmAurRepo : dhcwRepo,
        scope: "dhcw",
      })

      flushSync(() => {
        rendered.result.current()
        void rendered.setScope("cwm-aur")
      })

      await waitFor(() => {
        expect(dhcwWrite.held).toHaveBeenCalledOnce()
      })
      expect(cwmAurWrite).not.toHaveBeenCalled()

      dhcwWrite.release()
      await dhcwWrite.released
      await tick()
      await waitFor(() => {
        expect(rendered.queryClient.isMutating()).toBe(0)
      })

      expect(
        rendered.heldState.writeHold.getSnapshot()?.request.tenantSlug,
      ).toBe("dhcw")
    },
  )

  describe.each(LET_GO)("once %s while it is under way", (_letGo, discard) => {
    it.each(WRITES)(
      "holds nothing for %s's lost answer",
      async (_name, call, useWrite) => {
        const { heldState, write, answer } = renderHeldWrite(call, useWrite)

        await write()
        flushSync(() => {
          discard(heldState)
        })
        await answer()

        expect(heldState.writeHold.getSnapshot()).toBeNull()
      },
    )

    it.each(WRITES)(
      "suppresses %s's write hold and caller onSuccess/onError when discarded immediately before microtasks settle",
      async (_name, call, useWrite) => {
        const okCall = holdCall(() =>
          Promise.resolve({
            status: "saved" as const,
            family: MEDICINES_AND_DIAGNOSTICS,
          }),
        )
        const okRendered = renderRoadmapsHook(useWrite, {
          authMode: "api",
          authState: apiConnected(both),
          repository: {
            ...createInMemoryRoadmapRepository(),
            [call]: okCall.held,
          },
          scope: "dhcw",
        })
        const onSuccess = vi.fn()

        flushSync(() => {
          okRendered.result.current({ onSuccess })
          discard(okRendered.heldState)
        })
        await waitFor(() => {
          expect(okCall.held).toHaveBeenCalledOnce()
        })
        okCall.release()
        await okCall.released
        await tick()
        await waitFor(() => {
          expect(okRendered.queryClient.isMutating()).toBe(0)
        })
        expect(onSuccess).not.toHaveBeenCalled()
        expect(okRendered.heldState.writeHold.getSnapshot()).toBeNull()

        const failCall = holdCall(() => Promise.reject(new AppError("network")))
        const failRendered = renderRoadmapsHook(useWrite, {
          authMode: "api",
          authState: apiConnected(both),
          repository: {
            ...createInMemoryRoadmapRepository(),
            [call]: failCall.held,
          },
          scope: "dhcw",
        })
        const onError = vi.fn()

        flushSync(() => {
          failRendered.result.current({ onError })
          discard(failRendered.heldState)
        })
        await waitFor(() => {
          expect(failCall.held).toHaveBeenCalledOnce()
        })
        failCall.release()
        await failCall.released.catch(() => undefined)
        await tick()
        await waitFor(() => {
          expect(failRendered.queryClient.isMutating()).toBe(0)
        })
        expect(onError).not.toHaveBeenCalled()
      },
    )
  })

  it.each(WRITES)(
    "still delivers caller onError for a same-tenant %s error such as session expiry",
    async (_name, call, useWrite) => {
      const error = new AppError("unauthenticated")
      const rendered = renderRoadmapsHook(useWrite, {
        authMode: "api",
        authState: apiConnected(both),
        repository: {
          ...createInMemoryRoadmapRepository(),
          [call]: () => Promise.reject(error),
        },
        scope: "dhcw",
      })
      const onError = vi.fn()

      flushSync(() => {
        rendered.result.current({ onError })
      })

      await waitFor(() => {
        expect(onError).toHaveBeenCalledWith(error)
      })
    },
  )
})
