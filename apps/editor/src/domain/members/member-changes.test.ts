import { describe, expect, it } from "vitest"

import type { Permission } from "@/domain/auth/api-session"

import { roleChangeWarnings, soleEnabledAdmin } from "./member-changes"
import type { Member } from "./member"

// The shipped roles' permissions, as the API grants them (ADR-019).
const ADMIN: readonly Permission[] = [
  "roadmaps:create",
  "roadmaps:edit-any",
  "roadmaps:publish",
  "tags:edit",
  "lists:edit",
  "members:manage",
  "assignments:manage",
  "content:redact",
  "tenant:settings",
]
const PRODUCT_LEAD: readonly Permission[] = [
  "roadmaps:create",
  "roadmaps:edit",
  "roadmaps:publish",
  "tags:edit",
]
const VIEWER: readonly Permission[] = []

describe("roleChangeWarnings", () => {
  it.each([
    ["Product Lead → Admin", PRODUCT_LEAD, ADMIN, [true, false, true, false]],
    ["Product Lead → Viewer", PRODUCT_LEAD, VIEWER, [true, true, false, false]],
    ["Admin → Product Lead", ADMIN, PRODUCT_LEAD, [false, true, false, true]],
    ["Admin → Viewer", ADMIN, VIEWER, [false, true, false, true]],
    [
      "Viewer → Product Lead",
      VIEWER,
      PRODUCT_LEAD,
      [false, false, false, false],
    ],
    ["Viewer → Admin", VIEWER, ADMIN, [false, false, false, false]],
    [
      "Product Lead → Product Lead",
      PRODUCT_LEAD,
      PRODUCT_LEAD,
      [false, false, false, false],
    ],
  ] as const)(
    "%s",
    (_, from, to, [ends, deletesPrivateEdits, keepsPrivateEdits, revokes]) => {
      expect(roleChangeWarnings(from, to)).toEqual({
        endsAssignments: ends,
        deletesPrivateEdits,
        keepsPrivateEdits,
        revokesInvitations: revokes,
      })
    },
  )

  it("reads each rule from the permissions alone, whatever the roles are called", () => {
    expect(
      roleChangeWarnings(["roadmaps:edit-any"], ["roadmaps:edit"]),
    ).toEqual({
      endsAssignments: false,
      deletesPrivateEdits: true,
      keepsPrivateEdits: false,
      revokesInvitations: false,
    })
    expect(
      roleChangeWarnings(["roadmaps:edit"], ["roadmaps:edit-any"]),
    ).toEqual({
      endsAssignments: true,
      deletesPrivateEdits: false,
      keepsPrivateEdits: true,
      revokesInvitations: false,
    })
    expect(roleChangeWarnings(["members:manage"], [])).toEqual({
      endsAssignments: false,
      deletesPrivateEdits: false,
      keepsPrivateEdits: false,
      revokesInvitations: true,
    })
  })
})

const ADMIN_ROLE = { id: "admin", name: "Admin", systemKey: "admin" }
const LEAD_ROLE = {
  id: "lead",
  name: "Product Lead",
  systemKey: "product_lead",
}

function member(
  personId: string,
  role: Member["role"],
  disabled: boolean | null = false,
): Member {
  return {
    personId,
    displayName: personId,
    role,
    management:
      disabled === null ? null : { emails: [], lastSignInAt: null, disabled },
  }
}

describe("soleEnabledAdmin", () => {
  it.each([
    ["the one enabled Admin", [member("a", ADMIN_ROLE)], "a", true],
    [
      "one of two enabled Admins",
      [member("a", ADMIN_ROLE), member("b", ADMIN_ROLE)],
      "a",
      false,
    ],
    [
      "the enabled Admin beside a disabled one",
      [member("a", ADMIN_ROLE), member("b", ADMIN_ROLE, true)],
      "a",
      true,
    ],
    [
      "a disabled Admin beside an enabled one",
      [member("a", ADMIN_ROLE), member("b", ADMIN_ROLE, true)],
      "b",
      false,
    ],
    [
      "a disabled Admin who is the only Admin",
      [member("b", ADMIN_ROLE, true), member("c", LEAD_ROLE)],
      "b",
      false,
    ],
    [
      "a Product Lead beside one Admin",
      [member("a", ADMIN_ROLE), member("c", LEAD_ROLE)],
      "c",
      false,
    ],
    ["a member not listed", [member("a", ADMIN_ROLE)], "z", false],
  ] as const)("%s: %s", (_, members, personId, expected) => {
    expect(soleEnabledAdmin(members, personId)).toBe(expected)
  })
})
