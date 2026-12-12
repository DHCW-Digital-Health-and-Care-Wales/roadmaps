import type { Permission } from "@/domain/auth/api-session"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { MemberRole } from "@/domain/members/invitation"
import type { Member, MemberManagement } from "@/domain/members/member"
import type { MembersRepository } from "@/domain/members/members-repository"

/** A session in DHCW whose role gives `permissions` (test code only). */
function createTestSessionWith(permissions: readonly Permission[]) {
  const session = createTestApiSession()
  return createTestApiSession({
    memberships: session.memberships.map((membership) => ({
      ...membership,
      permissions,
    })),
  })
}

/** An Admin's session, which may manage members (test code only). */
export const MANAGER_SESSION = createTestSessionWith([
  "members:manage",
  "roadmaps:edit-any",
])

/**
 * A connected session holding DHCW with `permissions`, or no tenant at all with `null`
 * (test code only).
 */
export function connectedWith(permissions: readonly Permission[] | null) {
  return apiConnected(
    permissions === null
      ? createTestApiSession({ memberships: [] })
      : createTestSessionWith(permissions),
  )
}

/** A Product Lead's session, which may not (test code only). */
export const LEAD_SESSION = createTestSessionWith(["roadmaps:edit"])

/** The shipped roles, as the API names them (test code only). */
export const ROLES = {
  admin: {
    id: "a1b2c3d4-0000-4000-8000-000000000011",
    name: "Admin",
    systemKey: "admin",
  },
  productLead: {
    id: "a1b2c3d4-0000-4000-8000-000000000003",
    name: "Product Lead",
    systemKey: "product_lead",
  },
  viewer: {
    id: "a1b2c3d4-0000-4000-8000-000000000013",
    name: "Viewer",
    systemKey: "viewer",
  },
} as const

/**
 * The shipped roles as the roles read answers, with the permissions their warnings
 * read (ADR-019; test code only).
 */
export const ROLES_READ = {
  admin: {
    ...ROLES.admin,
    permissions: ["members:manage", "roadmaps:edit-any"],
  },
  productLead: {
    ...ROLES.productLead,
    permissions: ["roadmaps:edit", "roadmaps:publish"],
  },
  viewer: { ...ROLES.viewer, permissions: [] },
} as const satisfies Record<keyof typeof ROLES, MemberRole>

let membersCreated = 0

/**
 * A member, a Product Lead, with no management details unless given, and a person ID
 * of its own (test code only).
 */
export function createTestMember(
  displayName: string,
  overrides: Partial<Member> = {},
): Member {
  membersCreated += 1
  return {
    personId: `00000000-0000-4000-8000-${String(membersCreated).padStart(12, "0")}`,
    displayName,
    role: ROLES.productLead,
    management: null,
    ...overrides,
  }
}

/** A member's management details: no email, never signed in, enabled (test code only). */
export function createTestManagement(
  overrides: Partial<MemberManagement> = {},
): MemberManagement {
  return { emails: [], lastSignInAt: null, disabled: false, ...overrides }
}

/** A members repository answering `listMembers` with `answer` (test code only). */
export function createTestMembersRepository(
  answer: () => Promise<Member[]>,
  overrides: Partial<MembersRepository> = {},
): MembersRepository & { readonly reads: () => number } {
  let reads = 0
  return {
    listRoles: () =>
      Promise.resolve(
        Object.values(ROLES).map((role) => ({ ...role, permissions: [] })),
      ),
    listInvitations: () => Promise.resolve([]),
    createInvitation: () => {
      throw new Error("Unexpected create")
    },
    reissueInvitation: () => {
      throw new Error("Unexpected reissue")
    },
    revokeInvitation: () => {
      throw new Error("Unexpected revoke")
    },
    changeMemberRole: () => {
      throw new Error("Unexpected role change")
    },
    removeMember: () => {
      throw new Error("Unexpected removal")
    },
    ...overrides,
    reads: () => reads,
    listMembers: () => {
      reads += 1
      return answer()
    },
  }
}
