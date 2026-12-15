import { QueryClient } from "@tanstack/svelte-query"
import { describe, expect, it } from "vitest"

import {
  removeAuthScopedQueries,
  tenantQueryKey,
} from "@/features/auth/auth-scoped-queries"
import { createAppHeldState } from "@/features/roadmaps/editing/held-state"

import { assignmentKeysFor } from "./assignment-queries.svelte.ts"

describe("assignmentKeysFor (STY-168 D7)", () => {
  it("puts a tenant's assignments under the tenant's root, apart from another tenant's", () => {
    const root = tenantQueryKey("dhcw")

    expect(assignmentKeysFor("dhcw").slice(0, root.length)).toEqual(root)
    expect(assignmentKeysFor("dhcw")).not.toEqual(assignmentKeysFor("cwm-aur"))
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
  ])("lets %s drop the assignments it read", (_event, end) => {
    const queryClient = new QueryClient()
    const dhcw = assignmentKeysFor("dhcw")
    queryClient.setQueryData(dhcw, {
      assignments: [
        { roadmapLocation: "r-1", personId: "p-1", displayName: "Carys" },
      ],
      assignableMembers: null,
    })

    end(queryClient)

    expect(queryClient.getQueryData(dhcw)).toBeUndefined()
  })
})
