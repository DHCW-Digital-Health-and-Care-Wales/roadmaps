import type {
  ListedInvitationResponse,
  MemberResponse,
  MeResponse,
  RoadmapItemResponse,
  RoadmapResponse,
  RoadmapTagResponse,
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
const DHCW_ADMIN_MEMBERSHIP = {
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

const VIEWER_ROLE = {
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

export const DHCW_ROLES = [
  {
    ...DHCW_ADMIN_MEMBERSHIP.role,
    permissions: [...DHCW_ADMIN_MEMBERSHIP.permissions],
  },
  {
    ...DHCW_MEMBERSHIP.role,
    permissions: [...DHCW_MEMBERSHIP.permissions],
  },
  { ...VIEWER_ROLE, permissions: [] },
]

export const PUBLIC_SERVICES = {
  id: "c0ffee00-0000-4000-8000-000000000003",
  name: {
    en: "Digital Services for the Public",
    cy: "Gwasanaethau Digidol Cyhoeddus",
  },
  colour: "#7b2d8e",
}

export const PUBLIC_HEALTH = {
  id: "c0ffee00-0000-4000-8000-000000000011",
  name: { en: "Public Health & Apps", cy: "Iechyd y Cyhoedd ac Apiau" },
  retiredAt: null,
}

const ALL_WALES = "c0ffee00-0000-4000-8000-000000000031"
const BETSI_CADWALADR = "c0ffee00-0000-4000-8000-000000000032"
export const CARDIFF_AND_VALE = "c0ffee00-0000-4000-8000-000000000033"
const DIGITAL_HEALTH = "c0ffee00-0000-4000-8000-000000000034"

/**
 * The organisations the items name, as the API lists them: All Wales first, then by
 * English name (STY-131), as the seed's NHS Wales bodies (`apps/api/tools/seed/lists.py`).
 */
export const DHCW_ORGANISATIONS = [
  {
    id: ALL_WALES,
    abbreviation: null,
    shortName: { en: "All Wales", cy: "Cymru gyfan" },
    name: { en: "All Wales (national)", cy: "Cymru gyfan (cenedlaethol)" },
    national: true,
    retiredAt: null,
  },
  {
    id: BETSI_CADWALADR,
    abbreviation: { en: "BCUHB", cy: null },
    shortName: { en: "Betsi Cadwaladr", cy: "Betsi Cadwaladr" },
    name: {
      en: "Betsi Cadwaladr University Health Board",
      cy: "Bwrdd Iechyd Prifysgol Betsi Cadwaladr",
    },
    national: false,
    retiredAt: null,
  },
  {
    id: CARDIFF_AND_VALE,
    abbreviation: { en: "CAVUHB", cy: null },
    shortName: { en: "Cardiff and Vale", cy: "Caerdydd a’r Fro" },
    name: {
      en: "Cardiff and Vale University Health Board",
      cy: "Bwrdd Iechyd Prifysgol Caerdydd a’r Fro",
    },
    national: false,
    retiredAt: null,
  },
  {
    id: DIGITAL_HEALTH,
    abbreviation: { en: "DHCW", cy: "IGDC" },
    shortName: {
      en: "Digital Health and Care Wales",
      cy: "Iechyd a Gofal Digidol Cymru",
    },
    name: {
      en: "Digital Health and Care Wales",
      cy: "Iechyd a Gofal Digidol Cymru",
    },
    national: false,
    retiredAt: null,
  },
] as const

/** The NHS Wales App's id, which its items are kept under. */
export const NHS_WALES_APP = "c0ffee00-0000-4000-8000-000000000023"

/** The NHS Wales App's published snapshot id in the read-only history stub. */
export const NHS_WALES_APP_PUBLISHED_SNAPSHOT =
  "c0ffee00-0000-4000-8000-000000000091"
/** The NHS Wales App's newer draft snapshot id used when `FakeApi.draftAhead` is active. */
export const NHS_WALES_APP_DRAFT_SNAPSHOT =
  "c0ffee00-0000-4000-8000-000000000092"
/** An earlier historical snapshot id for the NHS Wales App. */
export const NHS_WALES_APP_EARLIER_SNAPSHOT =
  "c0ffee00-0000-4000-8000-000000000090"
/** A snapshot id that `GET …/snapshots/{id}` refuses with `409 roadmap.snapshot_unreadable`. */
export const NHS_WALES_APP_UNREADABLE_SNAPSHOT =
  "c0ffee00-0000-4000-8000-000000000099"

/** The default snapshot id and publication time `listed()` assigns unless overridden. */
const DEFAULT_SNAPSHOT_ID = NHS_WALES_APP_PUBLISHED_SNAPSHOT
export const DEFAULT_PUBLISHED_AT = "2024-12-02T09:00:00Z"

/** A roadmap as the API lists it, with nothing optional unless `roadmap` gives it. */
export function listed(
  roadmap: Pick<RoadmapResponse, "id" | "slug" | "title"> &
    Partial<RoadmapResponse>,
): RoadmapResponse {
  return {
    shortName: roadmap.title.en,
    revision: 1,
    latestSnapshot: { id: DEFAULT_SNAPSHOT_ID, revision: 1 },
    publication: {
      snapshotId: DEFAULT_SNAPSHOT_ID,
      revision: 1,
      publishedAt: DEFAULT_PUBLISHED_AT,
    },
    hasUnpublishedChanges: false,
    family: null,
    category: null,
    statusLabel: null,
    productLead: null,
    lastUpdated: null,
    vision: null,
    serviceDescription: null,
    canEdit: true,
    canPublish: true,
    hasScratch: false,
    ...roadmap,
  }
}

/** An item as the API lists it, with nothing optional unless `fields` gives it. */
function item(
  fields: Pick<RoadmapItemResponse, "id" | "placement" | "position" | "title"> &
    Partial<RoadmapItemResponse>,
): RoadmapItemResponse {
  return {
    description: null,
    expectedOutcome: null,
    phase: null,
    details: null,
    tags: [],
    organisationIds: [],
    ...fields,
  }
}

/**
 * DHCW's roadmaps, like the API's seeded ones (`apps/api/tools/seed/tenants/dhcw.py`): one
 * in a family and one in none, published and not, Welsh beside English and English alone.
 */
export const DHCW_ROADMAPS: readonly RoadmapResponse[] = [
  listed({
    id: "c0ffee00-0000-4000-8000-000000000022",
    slug: "national-data-resource",
    title: { en: "National Data Resource", cy: null },
    publication: null,
  }),
  listed({
    id: NHS_WALES_APP,
    slug: "nhs-wales-app",
    title: { en: "NHS Wales App", cy: "Ap GIG Cymru" },
    family: PUBLIC_SERVICES,
    category: PUBLIC_HEALTH,
    statusLabel: { en: "Live", cy: "Byw" },
    productLead: "Ffion Morgan",
    lastUpdated: "2024-12-02",
    vision: {
      en: "Everyone in Wales can manage their health from their phone.",
      cy: "Gall pawb yng Nghymru reoli eu hiechyd o'u ffôn.",
    },
    serviceDescription: {
      en: "The national app for booking, prescriptions and records.",
      cy: "Yr ap cenedlaethol ar gyfer apwyntiadau, presgripsiynau a chofnodion.",
    },
  }),
]

const ACCESSIBILITY = {
  id: "c0ffee00-0000-4000-8000-000000000041",
  name: { en: "Accessibility", cy: "Hygyrchedd" },
}
const CYBER_SECURITY = {
  id: "c0ffee00-0000-4000-8000-000000000042",
  name: { en: "Cyber security", cy: "Seiberddiogelwch" },
}
const DATA_SHARING = {
  id: "c0ffee00-0000-4000-8000-000000000043",
  name: { en: "Data sharing", cy: "Rhannu data" },
}
const PATIENT_SAFETY = {
  id: "c0ffee00-0000-4000-8000-000000000044",
  name: { en: "Patient safety", cy: "Diogelwch cleifion" },
}

/**
 * Every tag DHCW's roadmaps use, as `GET /tags` lists them: the NHS Wales App's, and more
 * from its other roadmaps than the item dialog offers at once (STY-253 D4).
 */
export const DHCW_TAGS: readonly RoadmapTagResponse[] = [
  ...[
    "Appointments",
    "Bilingual services",
    "Cancer care",
    "Community nursing and care closer to home",
    "Diagnostics",
    "Electronic prescribing",
    "Maternity",
    "Mental health",
    "Primary care",
    "Referrals",
    "Vaccinations",
    "Waiting lists",
  ].map((en, index) => ({
    id: `c0ffee00-0000-4000-8000-0000000004${String(index + 10)}`,
    name: { en, cy: null },
  })),
  ACCESSIBILITY,
  CYBER_SECURITY,
  DATA_SHARING,
  PATIENT_SAFETY,
].toSorted((a, b) => a.name.en.localeCompare(b.name.en))

/**
 * The NHS Wales App's items, a shortened subset of the API's seeded ones
 * (`apps/api/tools/seed/tenants/dhcw.py`) over this fake's organisations, in page order:
 * one in each placement, every field a card shows among them, details in Welsh beside
 * English and in English alone, and tags by English name. The full-stack suite reads the
 * seed's own.
 */
export const NHS_WALES_APP_ITEMS: readonly RoadmapItemResponse[] = [
  item({
    id: "c0ffee00-0000-4000-8000-000000000101",
    placement: "recently-delivered",
    position: 1,
    title: {
      en: "Order repeat prescriptions",
      cy: "Archebu presgripsiynau amlroddadwy",
    },
    phase: { en: "Live", cy: "Byw" },
    tags: [ACCESSIBILITY, PATIENT_SAFETY],
    organisationIds: [ALL_WALES],
  }),
  item({
    id: "c0ffee00-0000-4000-8000-000000000102",
    placement: "now",
    position: 1,
    title: {
      en: "Book GP appointments",
      cy: "Trefnu apwyntiadau meddyg teulu",
    },
    description: {
      en: "See and book the appointments your practice offers online.",
      cy: "Gweld a threfnu'r apwyntiadau y mae eich practis yn eu cynnig ar-lein.",
    },
    details: {
      en: "Choose a time that suits you\n- See free appointments at your practice\n-- Morning and evening slots\nReminders before your appointment",
      cy: "Dewiswch amser sy'n addas i chi\n- Gweld apwyntiadau rhydd yn eich practis\n-- Slotiau bore a min nos\nNodiadau atgoffa cyn eich apwyntiad",
    },
    tags: [ACCESSIBILITY, DATA_SHARING],
    organisationIds: [CARDIFF_AND_VALE, BETSI_CADWALADR],
  }),
  item({
    id: "c0ffee00-0000-4000-8000-000000000104",
    placement: "next",
    position: 1,
    title: {
      en: "Proxy access for carers",
      cy: "Mynediad dirprwy i ofalwyr",
    },
    details: {
      en: "Consent recorded by the practice\n- Reviewed every year\nAccess ends when consent does",
      cy: null,
    },
    tags: [CYBER_SECURITY],
    organisationIds: [ALL_WALES],
  }),
  item({
    id: "c0ffee00-0000-4000-8000-000000000105",
    placement: "later",
    position: 1,
    title: { en: "Share data from wearable devices", cy: null },
  }),
  item({
    id: "c0ffee00-0000-4000-8000-000000000106",
    placement: "delivered-this-year",
    position: 1,
    title: {
      en: "Sign in with your fingerprint or face",
      cy: "Mewngofnodi gyda'ch ôl bys neu'ch wyneb",
    },
    expectedOutcome: {
      en: "One secure sign-in for every NHS Wales service.",
      cy: "Un ffordd ddiogel o fewngofnodi i bob gwasanaeth GIG Cymru.",
    },
    tags: [ACCESSIBILITY, CYBER_SECURITY],
    organisationIds: [DIGITAL_HEALTH, ALL_WALES],
  }),
  item({
    id: "c0ffee00-0000-4000-8000-000000000107",
    placement: "not-doing",
    position: 1,
    title: {
      en: "Video consultations in the app",
      cy: "Ymgynghoriadau fideo yn yr ap",
    },
  }),
]

/**
 * What the public sees of the NHS Wales App while `FakeApi.draftAhead` is active, so a
 * comparison has each kind of change to an item but a new order (STY-278): one edited, one
 * moved, one the draft removed and one it added, beside three the same.
 */
export const NHS_WALES_APP_PUBLISHED_ITEMS: readonly RoadmapItemResponse[] = [
  item({
    id: "c0ffee00-0000-4000-8000-000000000103",
    placement: "now",
    position: 2,
    title: { en: "Message your practice", cy: "Anfon neges at eich practis" },
    description: {
      en: "Send a question without phoning.",
      cy: "Anfon cwestiwn heb ffonio.",
    },
  }),
  ...NHS_WALES_APP_ITEMS.flatMap((current): RoadmapItemResponse[] => {
    switch (current.title.en) {
      case "Book GP appointments":
        return [
          {
            ...current,
            description: {
              en: "See the appointments your practice offers online.",
              cy: "Gweld yr apwyntiadau y mae eich practis yn eu cynnig ar-lein.",
            },
            details: {
              en: "Choose a time that suits you\n- See free appointments at your practice",
              cy: "Dewiswch amser sy'n addas i chi\n- Gweld apwyntiadau rhydd yn eich practis",
            },
            tags: [ACCESSIBILITY, PATIENT_SAFETY],
            organisationIds: [CARDIFF_AND_VALE],
          },
        ]
      case "Proxy access for carers":
        return [{ ...current, placement: "later" }]
      case "Share data from wearable devices":
        return []
      default:
        return [current]
    }
  }),
]

/** `count` items in Later that the published version has and the shared draft doesn't. */
export const moreRemovedItems = (count: number): RoadmapItemResponse[] =>
  Array.from({ length: count }, (_, index) =>
    item({
      id: `c0ffee00-0000-4000-8000-${String(900 + index).padStart(12, "0")}`,
      placement: "later",
      position: 100 + index,
      title: {
        en: `Older service ${String(index + 1)}`,
        cy: `Hen wasanaeth ${String(index + 1)}`,
      },
    }),
  )
