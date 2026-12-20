import type {
  ListedInvitationResponse,
  MemberResponse,
  MeResponse,
} from "@roadmaps/api-types"

/** Who signs in: a person, and their tenants. */
export interface FakePerson {
  readonly personId: string
  readonly displayName: string
  readonly email: string
  readonly memberships?: MeResponse["memberships"]
}

export type FakeMember = Omit<MemberResponse, "management"> & {
  readonly managed: NonNullable<MemberResponse["management"]>
}

export const DHCW_MEMBERSHIP = {
  tenantId: "a1b2c3d4-0000-4000-8000-000000000002",
  tenantSlug: "dhcw",
  name: {
    en: "Digital Health and Care Wales",
    cy: "Iechyd a Gofal Digidol Cymru",
  },
  role: {
    id: "a1b2c3d4-0000-4000-8000-000000000003",
    name: "Product Lead",
    systemKey: "product_lead",
  },
  // The shipped Product Lead role's (ADR-019 _The catalogue and the shipped roles_).
  permissions: [
    "roadmaps:create",
    "roadmaps:edit",
    "roadmaps:publish",
    "tags:edit",
  ],
} as const satisfies MeResponse["memberships"][number]

/** DHCW's shipped Admin role: every permission but `roadmaps:edit` (ADR-019). */
export const DHCW_ADMIN_MEMBERSHIP = {
  ...DHCW_MEMBERSHIP,
  role: {
    id: "a1b2c3d4-0000-4000-8000-000000000011",
    name: "Admin",
    systemKey: "admin",
  },
  permissions: [
    "roadmaps:create",
    "roadmaps:edit-any",
    "roadmaps:publish",
    "tags:edit",
    "lists:edit",
    "members:manage",
    "assignments:manage",
    "content:redact",
    "tenant:settings",
  ],
} as const satisfies MeResponse["memberships"][number]

export const VIEWER_ROLE = {
  id: "a1b2c3d4-0000-4000-8000-000000000013",
  name: "Viewer",
  systemKey: "viewer",
} as const

export const CARYS: FakePerson = {
  personId: "6f1c3a52-8a8e-4c1e-9d55-0b6a3c1e2f40",
  displayName: "Carys Evans",
  email: "carys.evans@example.test",
}

export const GARETH: FakePerson = {
  personId: "0d9b2c11-5f3e-4a7d-8b21-7e6f5a4c3b20",
  displayName: "Gareth Davies",
  email: "gareth.davies@example.test",
}

/** A DHCW Product Lead assigned to no roadmap (STY-182). */
export const NIA: FakePerson = {
  personId: "5b8e1f27-4d3c-4a9b-8e6f-2c1d0e9f8a70",
  displayName: "Nia Williams",
  email: "nia.williams@example.test",
}

/** DHCW's Admin, who may manage its members (STY-113 D18). */
export const BETHAN: FakePerson = {
  personId: "3a7e5d90-2c4b-4f6a-9e81-5d2c1b0a9f30",
  displayName: "Bethan Hughes",
  email: "bethan.hughes@example.test",
  memberships: [DHCW_ADMIN_MEMBERSHIP],
}

/**
 * DHCW's active members, as the API lists them by name (STY-176), with what only a
 * member who may manage members sees: Bethan with two emails, a disabled Viewer who has
 * never signed in and has no identity.
 */
export const DHCW_MEMBERS: readonly FakeMember[] = [
  {
    personId: BETHAN.personId,
    displayName: BETHAN.displayName,
    role: DHCW_ADMIN_MEMBERSHIP.role,
    managed: {
      emails: [BETHAN.email, "b.hughes@example.test"],
      lastSignInAt: "2026-12-09T10:30:00Z",
      disabled: false,
    },
  },
  {
    personId: CARYS.personId,
    displayName: CARYS.displayName,
    role: DHCW_MEMBERSHIP.role,
    managed: {
      emails: [CARYS.email],
      lastSignInAt: "2026-12-10T08:15:00Z",
      disabled: false,
    },
  },
  {
    personId: GARETH.personId,
    displayName: GARETH.displayName,
    role: DHCW_MEMBERSHIP.role,
    managed: {
      emails: [GARETH.email],
      lastSignInAt: "2026-12-04T16:45:00Z",
      disabled: false,
    },
  },
  {
    personId: "9c4d2e18-6b7a-4c3d-8e5f-1a2b3c4d5e60",
    displayName: "Huw Owen",
    role: VIEWER_ROLE,
    managed: { emails: [], lastSignInAt: null, disabled: true },
  },
]

/** Nia as DHCW lists her once she has joined (`FakeApi.addUnassignedLead`). */
export const NIA_MEMBER: FakeMember = {
  personId: NIA.personId,
  displayName: NIA.displayName,
  role: DHCW_MEMBERSHIP.role,
  managed: {
    emails: [NIA.email],
    lastSignInAt: "2026-12-11T09:00:00Z",
    disabled: false,
  },
}

const INVITATION = {
  id: "a1b2c3d4-0000-4000-8000-000000000021",
  email: "sian.morgan@care.example",
  provider: "local_mock",
  roleId: DHCW_MEMBERSHIP.role.id,
  invitedByKind: "person",
  invitedByDisplayName: BETHAN.displayName,
  invitedByPersonId: BETHAN.personId,
  canRevoke: true,
  createdAt: "2026-12-10T10:00:00Z",
  expiresAt: "2026-12-17T10:00:00Z",
  status: "pending",
} satisfies ListedInvitationResponse

export const DHCW_INVITATIONS: readonly ListedInvitationResponse[] = [
  INVITATION,
  {
    ...INVITATION,
    id: "a1b2c3d4-0000-4000-8000-000000000022",
    email: "eleri.hughes@care.example",
    roleId: DHCW_ADMIN_MEMBERSHIP.role.id,
    invitedByKind: "platform_job",
    invitedByDisplayName: null,
    invitedByPersonId: null,
    canRevoke: false,
  },
  {
    ...INVITATION,
    id: "a1b2c3d4-0000-4000-8000-000000000023",
    email: "rhian.jones@care.example",
    roleId: VIEWER_ROLE.id,
    status: "expired",
    createdAt: "2026-12-01T10:00:00Z",
    expiresAt: "2026-12-08T10:00:00Z",
  },
]
