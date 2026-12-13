import { describe, expect, it } from "vitest"

import type { AuthMode, AuthState } from "@/domain/auth/auth-client"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { sessionOf } from "@/features/roadmaps/testing/leads-page"
import { connected } from "@/test/connected-state"
import { renderHookWithProviders } from "@/test/render-with-providers"

import {
  useEditsAssignedOnly,
  useTenantPermission,
} from "./use-tenant-permission"

const [dhcw] = createTestApiSession().memberships
if (!dhcw) throw new Error("No DHCW membership")
const session = createTestApiSession({
  memberships: [
    { ...dhcw, permissions: ["roadmaps:create", "roadmaps:edit"] },
    { ...dhcw, tenantSlug: "viewers", permissions: [] },
  ],
})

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
      const { result } = renderHookWithProviders(
        () => useTenantPermission(tenantSlug, "roadmaps:create"),
        { authMode, authState },
      )

      expect(result.current).toBe(expected)
    },
  )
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
    const { result } = renderHookWithProviders(
      () => useEditsAssignedOnly("dhcw"),
      { authMode, authState },
    )

    expect(result.current).toBe(expected)
  })
})
