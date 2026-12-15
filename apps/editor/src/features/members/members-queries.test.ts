import { QueryClient } from "@tanstack/svelte-query"
import { describe, expect, it } from "vitest"

import {
  removeAuthScopedQueries,
  tenantQueryKey,
} from "@/features/auth/auth-scoped-queries"
import { createAppHeldState } from "@/features/roadmaps/editing/held-state"

import { membersKeysFor } from "./members-queries.svelte.ts"

describe("membersKeysFor (STY-113 D10)", () => {
  it("puts a tenant's members under the tenant's root, apart from another tenant's", () => {
    const root = tenantQueryKey("dhcw")

    expect(membersKeysFor("dhcw").list().slice(0, root.length)).toEqual(root)
    expect(membersKeysFor("dhcw").list()).not.toEqual(
      membersKeysFor("cwm-aur").list(),
    )
  })

  it.each([
    [
      "a sign-out",
      (queryClient: QueryClient) => {
        removeAuthScopedQueries(queryClient)
      },
    ],
    [
      "the tenant's removal from the session",
      (queryClient: QueryClient) => {
        const heldState = createAppHeldState(queryClient)
        heldState.holdTenant("dhcw")
        heldState.discard("tenant-removed", "dhcw")
      },
    ],
  ])("lets %s drop the members it read, emails included", (_event, end) => {
    const queryClient = new QueryClient()
    const dhcw = membersKeysFor("dhcw").list()
    queryClient.setQueryData(dhcw, [{ emails: ["bethan@example.test"] }])

    end(queryClient)

    expect(queryClient.getQueryData(dhcw)).toBeUndefined()
  })
})
