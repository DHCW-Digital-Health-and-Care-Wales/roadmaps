import { render } from "@testing-library/svelte"
import { flushSync } from "svelte"
import { describe, expect, it } from "vitest"

import type { Permission } from "@/domain/auth/api-session"
import type { AuthMode, AuthState } from "@/domain/auth/auth-client"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { testState } from "@/test/test-effect-root.svelte.ts"
import { connected } from "@/test/connected-state"

import AuthTestHost from "./testing/auth-test-host.svelte"
import { createFakeAuthClient } from "./testing/fake-auth-client"
import {
  useEditsAssignedOnly,
  useTenantPermission,
} from "./use-tenant-permission.svelte.ts"

const [dhcw] = createTestApiSession().memberships
if (!dhcw) throw new Error("No DHCW membership")
const session = createTestApiSession({
  memberships: [
    { ...dhcw, permissions: ["roadmaps:create", "roadmaps:edit"] },
    { ...dhcw, tenantSlug: "viewers", permissions: [] },
  ],
})

function sessionOf(permissions: readonly Permission[]) {
  const base = createTestApiSession()
  return {
    ...base,
    memberships: base.memberships.map((membership) => ({
      ...membership,
      permissions,
    })),
  }
}

describe("useTenantPermission (STY-129 S4)", () => {
  it.each<[string, AuthMode, AuthState, string | null, boolean]>([
    ["Sheets mode, which has no roles", "sheets", connected, null, true],
    [
      "a member whose role holds it",
      "api",
      apiConnected(session),
      "dhcw",
      true,
    ],
    [
      "the same member once the session has expired",
      "api",
      { status: "expired", session },
      "dhcw",
      true,
    ],
    [
      "a member whose role lacks it",
      "api",
      apiConnected(session),
      "viewers",
      false,
    ],
    [
      "a tenant the person doesn't hold",
      "api",
      apiConnected(session),
      "other",
      false,
    ],
    ["no tenant", "api", apiConnected(session), null, false],
    ["nobody signed in", "api", { status: "ready" }, "dhcw", false],
  ])(
    "answers for %s (%s mode)",
    (_name, authMode, authState, tenantSlug, expected) => {
      const client = createFakeAuthClient(authState, { mode: authMode })
      let permission: { readonly current: boolean } | undefined
      render(AuthTestHost, {
        client,
        run: () => {
          permission = useTenantPermission(tenantSlug, "roadmaps:create")
        },
      })

      expect(permission?.current).toBe(expected)
    },
  )

  it("tracks reactive tenantSlug getters across tenant switches", () => {
    const slug = testState<string | null>("dhcw")
    const client = createFakeAuthClient(apiConnected(session), { mode: "api" })
    let permission: { readonly current: boolean } | undefined
    render(AuthTestHost, {
      client,
      run: () => {
        permission = useTenantPermission(() => slug.value, "roadmaps:create")
      },
    })

    expect(permission?.current).toBe(true)
    slug.value = "viewers"
    flushSync()
    expect(permission?.current).toBe(false)
  })
})

describe("useEditsAssignedOnly (STY-170 D6, D19)", () => {
  it.each<[string, AuthMode, AuthState, boolean]>([
    ["Sheets mode, whose one role edits any", "sheets", connected, false],
    [
      "a Product Lead, who edits those assigned",
      "api",
      apiConnected(sessionOf(["roadmaps:edit"])),
      true,
    ],
    [
      "an Admin, who edits every roadmap",
      "api",
      apiConnected(sessionOf(["roadmaps:edit", "roadmaps:edit-any"])),
      false,
    ],
    ["a Viewer, who edits none", "api", apiConnected(sessionOf([])), false],
  ])("answers for %s", (_name, authMode, authState, expected) => {
    const client = createFakeAuthClient(authState, { mode: authMode })
    let assignedOnly: { readonly current: boolean } | undefined
    render(AuthTestHost, {
      client,
      run: () => {
        assignedOnly = useEditsAssignedOnly("dhcw")
      },
    })

    expect(assignedOnly?.current).toBe(expected)
  })
})
