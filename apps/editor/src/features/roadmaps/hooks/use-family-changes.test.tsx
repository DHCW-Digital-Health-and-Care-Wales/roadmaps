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
import { useAddFamily, useChangeFamily } from "./use-family-changes"

const [dhcw] = createTestApiSession().memberships
if (!dhcw) throw new Error("No DHCW membership")
const both = createTestApiSession({
  memberships: [dhcw, { ...dhcw, tenantSlug: "cwm-aur" }],
})

describe("useAddFamily and useChangeFamily (STY-134 S3)", () => {
  it.each([
    [
      "an addition",
      "addFamily",
      () => {
        const { mutate } = useAddFamily()
        return () => {
          mutate({ name: "Dental", colour: "#00796b" })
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
  ] as const)(
    "holds %s's lost answer for the tenant it was made in, though the hook has moved to another since",
    async (_name, call, useWrite) => {
      const { held, release, released } = holdCall(() =>
        Promise.resolve({ status: "unconfirmed" as const }),
      )
      const repository: RoadmapRepository = {
        ...createInMemoryRoadmapRepository(),
        [call]: held,
      }
      let scope = "dhcw"
      const { result, rerender, heldState } = renderHookWithProviders(
        useWrite,
        {
          authMode: "api",
          authState: apiConnected(both),
          repository,
          scope: () => scope,
        },
      )

      act(() => {
        result.current()
      })
      await waitFor(() => {
        expect(held).toHaveBeenCalledOnce()
      })
      scope = "cwm-aur"
      rerender()
      await act(async () => {
        release()
        await released
      })

      await waitFor(() => {
        expect(heldState.writeHold.getSnapshot()?.request.tenantSlug).toBe(
          "dhcw",
        )
      })
    },
  )
})
