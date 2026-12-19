import {
  zAuthProvidersResponse,
  zCategoriesResponse,
  zErrorResponse,
  zFamiliesResponse,
  zGetRoadmapScratchResponse,
  zInvitationLookupRequest,
  zInvitationLookupResponse,
  zMembersResponse,
  zRolesResponse,
  zInvitationsResponse,
  type ListedInvitationResponse,
  zMeResponse,
  zOrganisationsResponse,
  zRoadmapAssignmentsResponse,
  zRoadmapItemsResponse,
  zRoadmapSnapshotDetailResponse,
  zRoadmapSnapshotsResponse,
  zRoadmapsResponse,
  zSignInStartRequest,
  zSignInStartResponse,
  type ErrorCode,
  type InvitationLookupResponse,
  type MemberResponse,
  type MeResponse,
  type RoadmapItemResponse,
  type RoadmapResponse,
  type RoadmapSnapshotsResponse,
} from "@roadmaps/api-types"
import type { BrowserContext, Request, Route } from "@playwright/test"

const MINUTE = 60_000

/** The fake provider's origin: loopback http, as the local mock provider's (STY-106). */
const PROVIDER_ORIGIN = "http://127.0.0.1:9"

/** The refusals the API's callback sends back to sign-in (`STY-106` D9). */
export type Refusal =
  | "not_invited"
  | "person_disabled"
  | "entra_required"
  | "sign_in_cancelled"
  | "sign_in_failed"

/** The token of the one invitation this fake holds (`FakeApi.invite`). */
export const INVITATION_TOKEN = "fake-invitation-token-0123456789abcdefghijk"

/** Who signs in: a person, and their tenants. */
export interface FakePerson {
  readonly personId: string
  readonly displayName: string
  readonly email: string
  readonly memberships?: MeResponse["memberships"]
}

const DHCW_MEMBERSHIP = {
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
const NIA: FakePerson = {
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
const DHCW_MEMBERS: readonly (Omit<MemberResponse, "management"> & {
  readonly managed: NonNullable<MemberResponse["management"]>
})[] = [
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
const NIA_MEMBER: (typeof DHCW_MEMBERS)[number] = {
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

const DHCW_INVITATIONS: ListedInvitationResponse[] = [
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

const PUBLIC_SERVICES = {
  id: "c0ffee00-0000-4000-8000-000000000003",
  name: {
    en: "Digital Services for the Public",
    cy: "Gwasanaethau Digidol Cyhoeddus",
  },
  colour: "#7b2d8e",
}
const PUBLIC_HEALTH = {
  id: "c0ffee00-0000-4000-8000-000000000011",
  name: { en: "Public Health & Apps", cy: "Iechyd y Cyhoedd ac Apiau" },
}

const ALL_WALES = "c0ffee00-0000-4000-8000-000000000031"
const BETSI_CADWALADR = "c0ffee00-0000-4000-8000-000000000032"
const CARDIFF_AND_VALE = "c0ffee00-0000-4000-8000-000000000033"
const DIGITAL_HEALTH = "c0ffee00-0000-4000-8000-000000000034"

/**
 * The organisations the items name, as the API lists them: All Wales first, then by
 * English name (STY-131), as the seed's NHS Wales bodies (`apps/api/tools/seed/lists.py`).
 */
const DHCW_ORGANISATIONS = [
  {
    id: ALL_WALES,
    code: "National",
    shortName: "All Wales",
    name: { en: "All Wales", cy: "Cymru gyfan" },
    national: true,
  },
  {
    id: BETSI_CADWALADR,
    code: "BCUHB",
    shortName: "Betsi Cadwaladr",
    name: {
      en: "Betsi Cadwaladr University Health Board",
      cy: "Bwrdd Iechyd Prifysgol Betsi Cadwaladr",
    },
    national: false,
  },
  {
    id: CARDIFF_AND_VALE,
    code: "CAVUHB",
    shortName: "Cardiff and Vale",
    name: {
      en: "Cardiff and Vale University Health Board",
      cy: "Bwrdd Iechyd Prifysgol Caerdydd a’r Fro",
    },
    national: false,
  },
  {
    id: DIGITAL_HEALTH,
    code: "DHCW",
    shortName: "Digital Health and Care Wales",
    name: {
      en: "Digital Health and Care Wales",
      cy: "Iechyd a Gofal Digidol Cymru",
    },
    national: false,
  },
]

/** The NHS Wales App's id, which its items are kept under. */
const NHS_WALES_APP = "c0ffee00-0000-4000-8000-000000000023"

/** The header a signed-in write asserts its person by (STY-107 D8). */
const PERSON_HEADER = "x-roadmaps-person-id"

/** The default snapshot id and publication time `listed()` assigns unless overridden. */
export const NHS_WALES_APP_PUBLISHED_SNAPSHOT =
  "c0ffee00-0000-4000-8000-000000000091"
export const NHS_WALES_APP_DRAFT_SNAPSHOT =
  "c0ffee00-0000-4000-8000-000000000092"
export const NHS_WALES_APP_EARLIER_SNAPSHOT =
  "c0ffee00-0000-4000-8000-000000000090"
export const NHS_WALES_APP_UNREADABLE_SNAPSHOT =
  "c0ffee00-0000-4000-8000-000000000099"
const DEFAULT_SNAPSHOT_ID = NHS_WALES_APP_PUBLISHED_SNAPSHOT
const DEFAULT_PUBLISHED_AT = "2024-12-02T09:00:00Z"

/** A roadmap as the API lists it, with nothing optional unless `roadmap` gives it. */
function listed(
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
 * DHCW's roadmaps, like the API's seeded ones (`apps/api/tools/seed/roadmaps.py`): one
 * in a family and one in none, published and not, Welsh beside English and English alone.
 */
const DHCW_ROADMAPS: readonly RoadmapResponse[] = [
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
 * The NHS Wales App's items, a shortened subset of the API's seeded ones
 * (`apps/api/tools/seed/roadmaps.py`) over this fake's organisations, in page order:
 * one in each placement, every field a card shows among them, details in Welsh beside
 * English and in English alone, and tags by English name. The full-stack suite reads the
 * seed's own.
 */
const NHS_WALES_APP_ITEMS: readonly RoadmapItemResponse[] = [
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
 * DHCW's lists the editor reads, by the last segment of their path: its families and
 * categories by English name (STY-128), those the NHS Wales App is in.
 */
const LISTS = {
  families: () => zFamiliesResponse.parse({ families: [PUBLIC_SERVICES] }),
  categories: () => zCategoriesResponse.parse({ categories: [PUBLIC_HEALTH] }),
  organisations: () =>
    zOrganisationsResponse.parse({ organisations: DHCW_ORGANISATIONS }),
} as const

/** The sign-in providers the API enables (STY-123): the local mock provider, as the API's own E2E setup enables. */
const PROVIDERS = zAuthProvidersResponse.parse({
  providers: [{ id: "local_mock", allowedEmailDomains: ["*.example"] }],
})

/** A session's idle limit, from each answer that sets it. */
const IDLE_MS = 60 * MINUTE

/**
 * The Roadmaps API and its sign-in provider, stubbed in the browser for API mode's E2E
 * suite (STY-109 D20): the session, sign-in and its provider's callback, an invitation's
 * lookup (STY-112), and a tenant's reads, its members (STY-178) and roadmap
 * assignments (STY-180) included, for the
 * browser, clock, refusal and read-only states the real API cannot reach on cue. One per browser context, so a tab it opens
 * shares its session, as a real cookie would. Its answers pass the contract's generated
 * schemas (`@roadmaps/api-types`) before they are sent. It serves no write: the API's
 * writes, and the rules they keep, are tested against the real API
 * (`tests/e2e/full-stack/`). Any route it doesn't serve,
 * a sign-in body outside the contract, and a GET or a sign-in asserting a person, which
 * the editor never sends (STY-107 D4), is a violation, which fails the test.
 */
export class FakeApi {
  /** The person the browser's session belongs to, or `null` with none. */
  signedIn: FakePerson | null = null
  /** Who the provider signs in next. */
  nextPerson: FakePerson = CARYS
  /** A refusal the provider's callback answers with, in place of signing in. */
  nextRefusal: Refusal | null = null
  /** DHCW's roadmaps: the API's answer to a person who holds it. */
  private roadmaps = DHCW_ROADMAPS
  /** DHCW's members, by name. */
  private members = DHCW_MEMBERS
  /** Who may lead DHCW's roadmaps, by name. */
  private leads: readonly FakePerson[] = [CARYS, GARETH]
  /** DHCW's invitations, answered only to a person who may manage members; set it to show another list. */
  invitations = DHCW_INVITATIONS
  /** The `returnPath` each sign-in started with, in order. */
  readonly returnPaths: string[] = []
  /** The pending invitation `INVITATION_TOKEN` names, or `null` for none. */
  private invitation: InvitationLookupResponse | null = null
  readonly violations: string[] = []
  private signInAt = Date.now() - 5 * MINUTE
  private readonly pending = new Map<string, string>()
  /** Sign-ins started, so each gets its own `state`. */
  private signIns = 0
  /** Extra older snapshots appended to the NHS Wales App's read-only history stub (`STY-188`). */
  private extraSnapshots = 0
  /** Per-slug read-only stub override for `GET …/scratch` (`STY-218` S4, S8). */
  private readonly scratchOverrides = new Map<string, "present" | "failed">()

  private readonly appUrl: string

  /** `appUrl`: the app's address with its base path, where the provider sends tabs back. */
  constructor(appUrl: string) {
    this.appUrl = appUrl
  }

  /** Signs `person` in before the page loads, as a session already in the browser. */
  signIn(person: FakePerson = CARYS): void {
    this.signedIn = person
    this.signInAt = Date.now() - 5 * MINUTE
  }

  /**
   * Holds a pending invitation to DHCW under `INVITATION_TOKEN`, as the API's lookup
   * previews it (STY-112): from Gareth, as a Product Lead, signing in with the local mock
   * provider unless `overrides` say otherwise. Any other token is unavailable.
   */
  invite(overrides: Partial<InvitationLookupResponse> = {}): void {
    this.invitation = zInvitationLookupResponse.parse({
      tenant: { slug: DHCW_MEMBERSHIP.tenantSlug, name: DHCW_MEMBERSHIP.name },
      invitedByKind: "person",
      invitedByDisplayName: GARETH.displayName,
      role: { name: "Product Lead", systemKey: "product_lead" },
      provider: "local_mock",
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * MINUTE).toISOString(),
      ...overrides,
    })
  }

  async install(context: BrowserContext): Promise<void> {
    await context.route("**/api/v1/**", (route) => this.answer(route))
    await context.route(`${PROVIDER_ORIGIN}/**`, (route) =>
      this.provider(route),
    )
  }

  /**
   * Lists Nia Williams among DHCW's members and those who may be assigned, a Product
   * Lead who leads no roadmap yet (STY-182). Reads' answers only: nothing is written.
   */
  addUnassignedLead(): void {
    this.members = [...DHCW_MEMBERS, NIA_MEMBER]
    this.leads = [CARYS, GARETH, NIA]
  }

  /**
   * Lists `count` more roadmaps, untitled in Welsh, each led by Carys and titled `name`
   * and its number, as a tenant with many roadmaps answers (STY-182: more than three
   * shows `Show all`). A read's answer only: nothing is written.
   */
  moreRoadmaps(count: number, name = "Clinical service"): void {
    this.roadmaps = [
      ...this.roadmaps,
      ...Array.from({ length: count }, (_, index) => {
        const number = String(index + 1)
        return listed({
          id: `c0ffee00-0000-4000-8000-${number.padStart(12, "9")}`,
          slug: `service-${number}`,
          title: { en: `${name} ${number}`, cy: null },
        })
      }),
    ]
  }

  /**
   * Names the product family `name` in English and Welsh on the roadmaps listed in it,
   * as the list answers once an admin renames it (STY-196: a long name on a card). A
   * read's answer only: nothing is written.
   */
  familyNamed(name: string): void {
    this.roadmaps = this.roadmaps.map((roadmap) =>
      roadmap.family?.id === PUBLIC_SERVICES.id
        ? {
            ...roadmap,
            family: { ...roadmap.family, name: { en: name, cy: name } },
          }
        : roadmap,
    )
  }

  /**
   * Lists the roadmap at `slug` as one the person signed in may only read, as the API
   * answers a Viewer or a Product Lead not assigned to it (ADR-019, STY-139).
   */
  readOnly(slug: string): void {
    this.roadmaps = this.roadmaps.map((roadmap) =>
      roadmap.slug === slug
        ? { ...roadmap, canEdit: false, canPublish: false, hasScratch: false }
        : roadmap,
    )
  }

  /**
   * Lists the published roadmap at `slug` with unpublished shared-draft changes ahead of
   * its active publication (STY-228 `3A2`/`3A3`). Read-only stub: nothing is written.
   */
  draftAhead(slug: string): void {
    this.roadmaps = this.roadmaps.map((roadmap) =>
      roadmap.slug === slug && roadmap.publication !== null
        ? {
            ...roadmap,
            revision: roadmap.revision + 1,
            latestSnapshot: {
              id: NHS_WALES_APP_DRAFT_SNAPSHOT,
              revision: roadmap.revision + 1,
            },
            hasUnpublishedChanges: true,
          }
        : roadmap,
    )
  }

  /**
   * Adds `count` older snapshots to the NHS Wales App's read-only history list so
   * pagination (`Load older snapshots`, `STY-188` D15) is reachable in API-mode tests
   * and screenshots. Read-only stub: nothing is written.
   */
  moreSnapshots(count: number): void {
    this.extraSnapshots = Math.max(0, count)
  }

  /**
   * Answers `GET …/scratch` for `slug` with a stored private edit (and sets
   * `hasScratch: true`) so API-mode accessibility and screenshot runs can inspect
   * `PublishVersionDialog` and `UnpublishRoadmapDialog` private-edits warnings (`STY-218` S4).
   */
  withPrivateScratch(slug: string): void {
    this.scratchOverrides.set(slug, "present")
    this.roadmaps = this.roadmaps.map((roadmap) =>
      roadmap.slug === slug ? { ...roadmap, hasScratch: true } : roadmap,
    )
  }

  /**
   * Refuses `GET …/scratch` for `slug` with `503 service.unavailable` so API-mode
   * accessibility and screenshot runs can inspect the `S8` retryable warning (`STY-218` S8).
   */
  failScratchRead(slug: string): void {
    this.scratchOverrides.set(slug, "failed")
  }

  /** `/me`'s answer for `person`, as the API would give it now. */
  me(person: FakePerson): MeResponse {
    const now = Date.now()
    return zMeResponse.parse({
      personId: person.personId,
      displayName: person.displayName,
      identities: [
        {
          id: `${person.personId.slice(0, 8)}-0000-4000-8000-000000000001`,
          provider: "local_mock",
          email: person.email,
          lastSignInAt: new Date(this.signInAt).toISOString(),
          linkedAt: new Date(this.signInAt - 100 * MINUTE).toISOString(),
        },
      ],
      memberships: person.memberships ?? [DHCW_MEMBERSHIP],
      session: this.sessionTimes(now),
    })
  }

  private sessionTimes(now: number) {
    return {
      idleExpiresAt: new Date(now + IDLE_MS).toISOString(),
      absoluteExpiresAt: new Date(this.signInAt + 600 * MINUTE).toISOString(),
      signedInAt: new Date(this.signInAt).toISOString(),
      provider: "local_mock" as const,
    }
  }

  private async answer(route: Route): Promise<void> {
    const request = route.request()
    const path = new URL(request.url()).pathname.replace(/^.*\/api\/v1/, "")
    const call = `${request.method()} ${path}`
    switch (call) {
      case "GET /me":
        return this.signedIn
          ? route.fulfill({ json: this.me(this.signedIn) })
          : refuse(route, 401, "auth.unauthenticated")
      case "GET /auth/providers":
        return this.listProviders(route)
      case "POST /auth/sign-in":
        return this.startSignIn(route, request)
      case "POST /invitations/lookup":
        return this.lookUpInvitation(route, request)
    }
    const snapshotsList =
      /^GET \/tenants\/([^/]+)\/roadmaps\/([^/]+)\/snapshots$/.exec(call)
    if (snapshotsList) {
      const [, listSlug = "", listRoadmapId = ""] = snapshotsList
      return this.listSnapshotsRoute(
        route,
        decodeURIComponent(listSlug),
        decodeURIComponent(listRoadmapId),
      )
    }
    const snapshotRead =
      /^GET \/tenants\/([^/]+)\/roadmaps\/([^/]+)\/snapshots\/([^/]+)$/.exec(
        call,
      )
    if (snapshotRead) {
      const [, snapSlug = "", snapRoadmapId = "", snapId = ""] = snapshotRead
      return this.readSnapshotRoute(
        route,
        decodeURIComponent(snapSlug),
        decodeURIComponent(snapRoadmapId),
        decodeURIComponent(snapId),
      )
    }
    const read =
      /^GET \/tenants\/([^/]+)\/([a-z-]+)(?:\/([^/]+)\/(items|scratch))?$/.exec(
        call,
      )
    const [, slug = "", list = "", roadmapId, subResource] = read ?? []
    const tenantSlug = decodeURIComponent(slug)
    if (read && roadmapId !== undefined && list === "roadmaps") {
      const id = decodeURIComponent(roadmapId)
      if (subResource === "scratch") {
        const matched = this.roadmaps.find((roadmap) => roadmap.id === id)
        if (
          matched !== undefined &&
          this.scratchOverrides.get(matched.slug) === "failed"
        ) {
          if ((await route.request().headerValue(PERSON_HEADER)) !== null) {
            this.violations.push("a GET asserted a person")
          }
          if (!this.signedIn) return refuse(route, 401, "auth.unauthenticated")
          if (!matched.canEdit) {
            this.violations.push(
              `GET …/scratch called for read-only roadmap ${matched.slug}`,
            )
          }
          return refuse(route, 503, "service.unavailable")
        }
        return this.read(route, tenantSlug, () => this.readScratch(id))
      }
      return this.read(route, tenantSlug, () => this.listItems(id))
    }
    if (read && roadmapId === undefined && list === "roadmaps") {
      return this.read(route, tenantSlug, () =>
        zRoadmapsResponse.parse({ roadmaps: this.roadmaps }),
      )
    }
    if (read && roadmapId === undefined && list === "roadmap-assignments") {
      return this.read(route, tenantSlug, () =>
        this.listAssignments(tenantSlug),
      )
    }
    if (read && roadmapId === undefined && list === "members") {
      return this.read(route, tenantSlug, () => this.listMembers(tenantSlug))
    }
    if (
      read &&
      roadmapId === undefined &&
      (list === "invitations" || list === "roles")
    ) {
      return this.read(route, tenantSlug, () => {
        if (!this.manages(tenantSlug)) {
          this.violations.push("a management read without permission")
          return null
        }
        if (list === "invitations")
          return zInvitationsResponse.parse({ invitations: this.invitations })
        return zRolesResponse.parse({
          roles: [
            {
              ...DHCW_ADMIN_MEMBERSHIP.role,
              permissions: DHCW_ADMIN_MEMBERSHIP.permissions,
            },
            {
              ...DHCW_MEMBERSHIP.role,
              permissions: DHCW_MEMBERSHIP.permissions,
            },
            { ...VIEWER_ROLE, permissions: [] },
          ],
        })
      })
    }
    if (read && roadmapId === undefined && list in LISTS) {
      return this.read(route, tenantSlug, LISTS[list as keyof typeof LISTS])
    }
    this.violations.push(`${call}: not a route this suite fakes`)
    return refuse(route, 404, "request.not_found")
  }

  /**
   * A tenant's read, to a member, as a signed-in GET, which asserts no person (STY-107
   * D4): `answer`'s, or `request.not_found` when it finds nothing. Only DHCW is seeded,
   * so a read from another tenant a person holds is a violation, not DHCW's answer.
   */
  private async read(
    route: Route,
    tenantSlug: string,
    answer: () => unknown,
  ): Promise<void> {
    if ((await route.request().headerValue(PERSON_HEADER)) !== null) {
      this.violations.push("a GET asserted a person")
    }
    if (!this.signedIn) return refuse(route, 401, "auth.unauthenticated")
    const held = this.me(this.signedIn).memberships.some(
      (membership) => membership.tenantSlug === tenantSlug,
    )
    if (!held) {
      this.violations.push(`a read from a tenant not held: ${tenantSlug}`)
      return refuse(route, 404, "request.not_found")
    }
    if (tenantSlug !== DHCW_MEMBERSHIP.tenantSlug) {
      this.violations.push(
        `a read from a tenant this suite doesn't seed: ${tenantSlug}`,
      )
      return refuse(route, 404, "request.not_found")
    }
    const json = answer()
    return json === null
      ? refuse(route, 404, "request.not_found")
      : route.fulfill({ json })
  }

  /**
   * A roadmap's items (STY-137), at the roadmap's revision, as the API lists them: in
   * page order, each placement's numbered from 1, as the database holds them. A roadmap
   * DHCW doesn't list is `null`.
   */
  private listItems(roadmapId: string): unknown {
    const roadmap = this.roadmaps.find(({ id }) => id === roadmapId)
    if (!roadmap) return null
    return zRoadmapItemsResponse.parse({
      items: roadmapId === NHS_WALES_APP ? NHS_WALES_APP_ITEMS : [],
      revision: roadmap.revision,
    })
  }

  /**
   * The caller's private scratch for `roadmapId` (STY-186 S1): read-only roadmaps
   * (`!canEdit`) must never request `GET …/scratch`, so calling it for one is a
   * violation.
   */
  private readScratch(roadmapId: string): unknown {
    const roadmap = this.roadmaps.find(({ id }) => id === roadmapId)
    if (!roadmap) return null
    if (!roadmap.canEdit) {
      this.violations.push(
        `GET …/scratch called for read-only roadmap ${roadmap.slug}`,
      )
    }
    if (this.scratchOverrides.get(roadmap.slug) === "present") {
      return zGetRoadmapScratchResponse.parse({
        scratch: {
          version: "0190f1c2-0000-7000-8000-0000000000b1",
          baseRevision: roadmap.revision,
          updatedAt: "2026-12-18T09:30:00Z",
          payload: {
            roadmap: {
              title: null,
              statusLabel: {
                base: roadmap.statusLabel?.en ?? null,
                value: "Private draft status",
              },
              productLead: null,
              vision: null,
              serviceDescription: null,
              familyId: null,
              categoryId: null,
              lastUpdated: null,
            },
            items: [],
            newItems: [],
            orders: [],
            removals: [],
            newTags: [],
          },
          tags: [],
        },
      })
    }
    return zGetRoadmapScratchResponse.parse({ scratch: null })
  }

  /**
   * Read-only snapshot metadata rows for `roadmap` (newest save first), shared between
   * `GET …/snapshots` (`STY-188`) and `GET …/snapshots/{snapshotId}` (`STY-229`).
   */
  private snapshotRowsFor(
    roadmap: RoadmapResponse,
  ): readonly RoadmapSnapshotsResponse["snapshots"][number][] {
    if (roadmap.id !== NHS_WALES_APP) {
      return [
        {
          id: roadmap.latestSnapshot.id,
          revision: roadmap.latestSnapshot.revision,
          kind: "create",
          createdAt: "2026-12-01T10:15:00Z",
          author: { kind: "person", displayName: CARYS.displayName },
          note: "Initial draft roadmap",
          isPublished:
            roadmap.publication?.snapshotId === roadmap.latestSnapshot.id,
          isLatestDraft: true,
          lastPublishedAt: roadmap.publication?.publishedAt ?? null,
        },
      ]
    }
    const offset = this.extraSnapshots
    const hasDraftAhead =
      roadmap.latestSnapshot.id === NHS_WALES_APP_DRAFT_SNAPSHOT
    const rows: RoadmapSnapshotsResponse["snapshots"][number][] = []
    if (hasDraftAhead) {
      rows.push({
        id: NHS_WALES_APP_DRAFT_SNAPSHOT,
        revision: offset + 6,
        kind: "save",
        createdAt: "2026-12-14T09:35:00Z",
        author: { kind: "person", displayName: CARYS.displayName },
        note: "Updated appointment reminder wording for winter",
        isPublished: false,
        isLatestDraft: true,
        lastPublishedAt: null,
      })
    }
    const publishedIsActive =
      roadmap.publication?.snapshotId === NHS_WALES_APP_PUBLISHED_SNAPSHOT
    rows.push({
      id: NHS_WALES_APP_PUBLISHED_SNAPSHOT,
      revision: offset + 4,
      kind: "save",
      createdAt: hasDraftAhead
        ? "2026-12-10T09:00:00Z"
        : "2026-12-14T09:35:00Z",
      author: { kind: "person", displayName: CARYS.displayName },
      note: hasDraftAhead
        ? "Agreed at December programme board"
        : "Updated appointment reminder wording for winter",
      isPublished: publishedIsActive,
      isLatestDraft: !hasDraftAhead,
      lastPublishedAt: roadmap.publication?.publishedAt ?? DEFAULT_PUBLISHED_AT,
    })
    rows.push({
      id: NHS_WALES_APP_EARLIER_SNAPSHOT,
      revision: offset + 2,
      kind: "save",
      createdAt: "2026-11-18T14:20:00Z",
      author: { kind: "person", displayName: GARETH.displayName },
      note: "Added autumn prescription tracking items",
      isPublished:
        roadmap.publication?.snapshotId === NHS_WALES_APP_EARLIER_SNAPSHOT,
      isLatestDraft: false,
      lastPublishedAt: "2026-11-18T14:25:00Z",
    })
    const baseMs = Date.parse("2026-11-10T10:00:00Z")
    for (let index = 0; index < offset; index += 1) {
      const revision = offset - index
      const createdAt = new Date(
        baseMs - index * 2 * 24 * 60 * MINUTE,
      ).toISOString()
      const author =
        index % 4 === 0
          ? { kind: "person" as const, displayName: CARYS.displayName }
          : index % 4 === 1
            ? { kind: "person" as const, displayName: GARETH.displayName }
            : index % 4 === 2
              ? { kind: "system" as const, displayName: null }
              : { kind: "platform_job" as const, displayName: null }
      rows.push({
        id: `c0ffee00-0000-4000-8000-${String(800 + revision).padStart(12, "0")}`,
        revision,
        kind: revision === 1 ? "create" : "save",
        createdAt,
        author,
        note:
          index % 2 === 0
            ? `Routine roadmap checkpoint ${String(revision)}`
            : null,
        isPublished: false,
        isLatestDraft: false,
        lastPublishedAt: index % 3 === 0 ? createdAt : null,
      })
    }
    return rows
  }

  /**
   * Paginated snapshot list stub (`GET …/snapshots`, STY-223, STY-188): serves
   * schema-validated `All snapshots` and `Published versions` (`publishedOnly=true`)
   * pages with `beforeRevision` keyset pagination. Read-only: zero writes.
   */
  private async listSnapshotsRoute(
    route: Route,
    tenantSlug: string,
    roadmapId: string,
  ): Promise<void> {
    const search = new URL(route.request().url()).searchParams
    const rawLimit = search.get("limit")
    const rawBefore = search.get("beforeRevision")
    const rawPublishedOnly = search.get("publishedOnly")
    const limit = rawLimit === null ? 10 : Number(rawLimit)
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      this.violations.push(`invalid snapshots limit: ${String(rawLimit)}`)
      return refuse(route, 422, "request.invalid")
    }
    let beforeRevision: number | undefined
    if (rawBefore !== null) {
      const parsed = Number(rawBefore)
      if (!Number.isInteger(parsed) || parsed < 1) {
        this.violations.push(`invalid snapshots beforeRevision: ${rawBefore}`)
        return refuse(route, 422, "request.invalid")
      }
      beforeRevision = parsed
    }
    if (
      rawPublishedOnly !== null &&
      rawPublishedOnly !== "true" &&
      rawPublishedOnly !== "false"
    ) {
      this.violations.push(
        `invalid snapshots publishedOnly: ${rawPublishedOnly}`,
      )
      return refuse(route, 422, "request.invalid")
    }
    const publishedOnly = rawPublishedOnly === "true"

    return this.read(route, tenantSlug, () => {
      const roadmap = this.roadmaps.find(({ id }) => id === roadmapId)
      if (!roadmap) return null
      const paginate = <T>(
        entries: readonly T[],
        cursorOf: (entry: T) => number,
      ): { items: T[]; nextBeforeRevision: number | null } => {
        const matching =
          beforeRevision !== undefined
            ? entries.filter((entry) => cursorOf(entry) < beforeRevision)
            : entries
        const items = matching.slice(0, limit)
        const last = items[items.length - 1]
        return {
          items,
          nextBeforeRevision:
            matching.length > limit && last !== undefined
              ? cursorOf(last)
              : null,
        }
      }
      if (publishedOnly) {
        // STY-223 D1: publishedOnly pages on descending publish change-set revisions
        // ordered by most recent publication, kept distinct from each snapshot's own revision.
        const PUBLISH_REVISION_STEP = 10
        const published = [...this.snapshotRowsFor(roadmap)]
          .filter((row) => row.lastPublishedAt !== null)
          .sort((a, b) => {
            const byPublished = (b.lastPublishedAt ?? "").localeCompare(
              a.lastPublishedAt ?? "",
            )
            return byPublished !== 0 ? byPublished : b.revision - a.revision
          })
          .map((row, index, list) => ({
            row,
            publishRevision: (list.length - index) * PUBLISH_REVISION_STEP + 1,
          }))
        const { items, nextBeforeRevision } = paginate(
          published,
          (entry) => entry.publishRevision,
        )
        return zRoadmapSnapshotsResponse.parse({
          snapshots: items.map((entry) => entry.row),
          nextBeforeRevision,
        })
      }
      const { items, nextBeforeRevision } = paginate(
        [...this.snapshotRowsFor(roadmap)],
        (row) => row.revision,
      )
      return zRoadmapSnapshotsResponse.parse({
        snapshots: items,
        nextBeforeRevision,
      })
    })
  }

  /**
   * Single-snapshot read stub (`GET …/snapshots/{snapshotId}`, STY-184, STY-229): serves
   * schema-validated older, published, latest-draft, unreadable (`409`) and not-found
   * (`404`) responses for accessibility and screenshot runs. Read-only: zero writes.
   */
  private async readSnapshotRoute(
    route: Route,
    tenantSlug: string,
    roadmapId: string,
    snapshotId: string,
  ): Promise<void> {
    if ((await route.request().headerValue(PERSON_HEADER)) !== null) {
      this.violations.push("a GET asserted a person")
    }
    if (!this.signedIn) return refuse(route, 401, "auth.unauthenticated")
    const held = this.me(this.signedIn).memberships.some(
      (membership) => membership.tenantSlug === tenantSlug,
    )
    if (!held || tenantSlug !== DHCW_MEMBERSHIP.tenantSlug) {
      this.violations.push(`a read from an unseeded tenant: ${tenantSlug}`)
      return refuse(route, 404, "request.not_found")
    }
    const roadmap = this.roadmaps.find(({ id }) => id === roadmapId)
    if (!roadmap) return refuse(route, 404, "request.not_found")
    if (snapshotId === NHS_WALES_APP_UNREADABLE_SNAPSHOT) {
      return refuse(route, 409, "roadmap.snapshot_unreadable")
    }
    const meta = this.snapshotRowsFor(roadmap).find(
      (row) => row.id === snapshotId,
    )
    if (!meta) {
      return refuse(route, 404, "request.not_found")
    }
    const rawItems = roadmapId === NHS_WALES_APP ? NHS_WALES_APP_ITEMS : []
    const orgById = new Map(DHCW_ORGANISATIONS.map((org) => [org.id, org]))
    const snapshotItems = rawItems.map(({ organisationIds, ...rest }) => ({
      ...rest,
      organisations: organisationIds
        .map((id) => orgById.get(id))
        .filter((org): org is (typeof DHCW_ORGANISATIONS)[number] =>
          Boolean(org),
        ),
    }))
    const json = zRoadmapSnapshotDetailResponse.parse({
      ...meta,
      roadmap: {
        slug: roadmap.slug,
        shortName: roadmap.shortName,
        title: roadmap.title,
        statusLabel: roadmap.statusLabel,
        productLead: roadmap.productLead,
        lastUpdated:
          snapshotId === NHS_WALES_APP_EARLIER_SNAPSHOT
            ? "2026-11-18"
            : roadmap.lastUpdated,
        vision: roadmap.vision,
        serviceDescription: roadmap.serviceDescription,
        family: roadmap.family,
        category: roadmap.category,
      },
      items: snapshotItems,
    })
    return route.fulfill({ json })
  }

  /**
   * The tenant's assignments (STY-177), by roadmap slug then name: Carys leads each
   * roadmap she may edit (none `readOnly` lists), Gareth the NHS Wales App, and anyone
   * else who may be assigned (`addUnassignedLead`) none.
   * Who may be assigned only to a person whose role there may manage assignments or edit
   * roadmaps, `null` to anyone else.
   */
  private listAssignments(tenantSlug: string): unknown {
    const permissions =
      (this.signedIn &&
        this.me(this.signedIn).memberships.find(
          (membership) => membership.tenantSlug === tenantSlug,
        )?.permissions) ??
      []
    return zRoadmapAssignmentsResponse.parse({
      assignments: [...this.roadmaps]
        .sort((a, b) => a.slug.localeCompare(b.slug))
        .flatMap((roadmap) =>
          [CARYS, GARETH]
            .filter((lead) =>
              lead === CARYS ? roadmap.canEdit : roadmap.id === NHS_WALES_APP,
            )
            .map(({ personId, displayName }) => ({
              roadmapId: roadmap.id,
              personId,
              displayName,
            })),
        ),
      assignableMembers:
        permissions.includes("assignments:manage") ||
        permissions.includes("roadmaps:edit")
          ? this.leads.map(({ personId, displayName }) => ({
              personId,
              displayName,
            }))
          : null,
    })
  }

  private manages(tenantSlug: string) {
    return this.signedIn
      ? this.me(this.signedIn).memberships.some(
          (membership) =>
            membership.tenantSlug === tenantSlug &&
            membership.permissions.includes("members:manage"),
        )
      : false
  }

  /**
   * The tenant's members (STY-176), with their management details only for a signed-in
   * person whose role there holds `members:manage`.
   */
  private listMembers(tenantSlug: string): unknown {
    const manages = this.manages(tenantSlug)
    return zMembersResponse.parse({
      members: this.members.map(({ managed, ...member }) => ({
        ...member,
        management: manages ? managed : null,
      })),
    })
  }

  /** The enabled providers, as a public GET, which asserts no person (STY-123). */
  private async listProviders(route: Route): Promise<void> {
    if ((await route.request().headerValue(PERSON_HEADER)) !== null) {
      this.violations.push("a GET asserted a person")
    }
    return route.fulfill({ json: PROVIDERS })
  }

  /** A public lookup, by the token in its body (STY-112 S1): any unknown one is unavailable. */
  private async lookUpInvitation(
    route: Route,
    request: Request,
  ): Promise<void> {
    const body = zInvitationLookupRequest.safeParse(request.postDataJSON())
    if (!body.success) {
      this.violations.push(`lookup body ${String(request.postData())}`)
      return refuse(route, 422, "request.invalid")
    }
    if ((await request.headerValue(PERSON_HEADER)) !== null) {
      this.violations.push("a lookup asserted a person")
    }
    return this.invitation && body.data.token === INVITATION_TOKEN
      ? route.fulfill({ json: this.invitation })
      : refuse(route, 404, "invitation.unavailable")
  }

  private async startSignIn(route: Route, request: Request): Promise<void> {
    const body = zSignInStartRequest.safeParse(request.postDataJSON())
    if (
      !body.success ||
      !PROVIDERS.providers.some(({ id }) => id === body.data.provider)
    ) {
      this.violations.push(`sign-in body ${String(request.postData())}`)
      return refuse(route, 422, "request.invalid")
    }
    if ((await request.headerValue(PERSON_HEADER)) !== null) {
      this.violations.push("a sign-in asserted a person")
    }
    if (body.data.purpose === "redeem") {
      this.violations.push(
        "a redeeming sign-in, which runs only in full-stack/",
      )
      return refuse(route, 422, "request.invalid")
    }
    this.signIns += 1
    const state = String(this.signIns)
    const { returnPath } = body.data
    this.pending.set(state, returnPath)
    this.returnPaths.push(returnPath)
    return route.fulfill({
      json: zSignInStartResponse.parse({
        authorizationUrl: `${PROVIDER_ORIGIN}/authorize?state=${state}`,
      }),
    })
  }

  /** The provider signs `nextPerson` in, or refuses, and sends the tab back (STY-106 D9). */
  private async provider(route: Route): Promise<void> {
    const state = new URL(route.request().url()).searchParams.get("state") ?? ""
    const returnPath = this.pending.get(state)
    if (returnPath === undefined) {
      this.violations.push(`the provider was reached with no sign-in started`)
      return route.abort()
    }
    this.pending.delete(state)
    if (this.nextRefusal) {
      const code = this.nextRefusal
      this.nextRefusal = null
      return redirect(route, `${this.appUrl}#/sign-in?error=${code}`)
    }
    this.signIn(this.nextPerson)
    const query =
      returnPath === "/" ? "" : `?returnTo=${encodeURIComponent(returnPath)}`
    return redirect(route, `${this.appUrl}#/auth/callback${query}`)
  }
}

function refuse(route: Route, status: number, code: ErrorCode): Promise<void> {
  return route.fulfill({
    status,
    json: zErrorResponse.parse({ code, detail: code, params: {} }),
  })
}

function redirect(route: Route, location: string): Promise<void> {
  return route.fulfill({ status: 302, headers: { location } })
}
