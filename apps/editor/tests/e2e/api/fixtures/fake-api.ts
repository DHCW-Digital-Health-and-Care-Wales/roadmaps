import {
  zAuthProvidersResponse,
  zCategoriesResponse,
  zChangeFamilyRequest,
  zCreateFamilyRequest,
  zCreateRoadmapRequest,
  zErrorResponse,
  zExtendSessionResponse,
  zFamiliesResponse,
  zMeResponse,
  zOrganisationsResponse,
  zRoadmapFamilyResponse,
  zRoadmapItemsResponse,
  zRoadmapResponse,
  zRoadmapsResponse,
  zSignInStartRequest,
  zSignInStartResponse,
  zSignOutResponse,
  type CategoriesResponse,
  type ErrorCode,
  type FamiliesResponse,
  type MeResponse,
  type OidcProviderId,
  type OrganisationsResponse,
  type RoadmapItemResponse,
  type RoadmapResponse,
} from "@roadmaps/api-types"
import type { BrowserContext, Request, Route } from "@playwright/test"
import { isDeepStrictEqual } from "node:util"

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

/** An Admin of DHCW, whose role may change its lists (ADR-019). */
export const SIAN: FakePerson = {
  personId: "3b2a1c00-1111-4222-8333-444455556666",
  displayName: "Siân Pritchard",
  email: "sian.pritchard@example.test",
  memberships: [
    {
      ...DHCW_MEMBERSHIP,
      role: {
        id: "a1b2c3d4-0000-4000-8000-000000000009",
        name: "Admin",
        systemKey: "admin",
      },
      // The shipped Admin role's (ADR-019 _The catalogue and the shipped roles_).
      permissions: [
        "roadmaps:create",
        "roadmaps:edit",
        "roadmaps:edit-any",
        "roadmaps:publish",
        "tags:edit",
        "lists:edit",
        "members:manage",
        "assignments:manage",
      ],
    },
  ],
}

const PERSON_HEADER = "x-roadmaps-person-id"

const SINGLE_RECORD = {
  id: "c0ffee00-0000-4000-8000-000000000001",
  name: { en: "Single Record", cy: "Cofnod Sengl" },
  colour: "#12a3c9",
}
const MEDICINES = {
  id: "c0ffee00-0000-4000-8000-000000000002",
  name: { en: "Medicines & Diagnostics", cy: "Meddyginiaethau a Diagnosteg" },
  colour: "#006747",
}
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
const COMMUNITY = {
  id: "c0ffee00-0000-4000-8000-000000000012",
  name: {
    en: "GP & Community Services",
    cy: "Meddygon Teulu a Gwasanaethau Cymunedol",
  },
}

/** DHCW's families, as the API lists them: by English name (STY-128). */
const DHCW_FAMILIES: FamiliesResponse["families"] = [
  PUBLIC_SERVICES,
  MEDICINES,
  SINGLE_RECORD,
]
/** DHCW's categories, as the API lists them: by English name (STY-128). */
const DHCW_CATEGORIES: CategoriesResponse["categories"] = [
  COMMUNITY,
  PUBLIC_HEALTH,
]

/**
 * Some of DHCW's organisations, as the API lists them: All Wales first, then by English
 * name (STY-131), as the seed's NHS Wales bodies (`apps/api/tools/seed/lists.py`).
 */
const DHCW_ORGANISATIONS: OrganisationsResponse["organisations"] = [
  {
    id: "c0ffee00-0000-4000-8000-000000000031",
    code: "National",
    shortName: "All Wales",
    name: { en: "All Wales", cy: "Cymru gyfan" },
    national: true,
  },
  {
    id: "c0ffee00-0000-4000-8000-000000000032",
    code: "BCUHB",
    shortName: "Betsi Cadwaladr",
    name: {
      en: "Betsi Cadwaladr University Health Board",
      cy: "Bwrdd Iechyd Prifysgol Betsi Cadwaladr",
    },
    national: false,
  },
  {
    id: "c0ffee00-0000-4000-8000-000000000033",
    code: "CAVUHB",
    shortName: "Cardiff and Vale",
    name: {
      en: "Cardiff and Vale University Health Board",
      cy: "Bwrdd Iechyd Prifysgol Caerdydd a’r Fro",
    },
    national: false,
  },
  {
    id: "c0ffee00-0000-4000-8000-000000000034",
    code: "DHCW",
    shortName: "Digital Health and Care Wales",
    name: {
      en: "Digital Health and Care Wales",
      cy: "Iechyd a Gofal Digidol Cymru",
    },
    national: false,
  },
  {
    id: "c0ffee00-0000-4000-8000-000000000035",
    code: "PHW",
    shortName: "Public Health Wales",
    name: { en: "Public Health Wales", cy: "Iechyd Cyhoeddus Cymru" },
    national: false,
  },
]

/**
 * A roadmap as the API lists it, with nothing optional unless `roadmap` gives it, and
 * editable and publishable by whoever signs in.
 */
function listed(
  roadmap: Pick<RoadmapResponse, "id" | "slug" | "title"> &
    Partial<RoadmapResponse>,
): RoadmapResponse {
  return {
    shortName: roadmap.title.en,
    revision: 1,
    published: true,
    family: null,
    category: null,
    statusLabel: null,
    productLead: null,
    lastUpdated: null,
    vision: null,
    serviceDescription: null,
    canEdit: true,
    canPublish: true,
    ...roadmap,
  }
}

/**
 * DHCW's roadmaps, like the API's seeded ones (`apps/api/tools/seed/roadmaps.py`): in
 * families and in none, published and not, Welsh beside English and English alone.
 */
const DHCW_ROADMAPS: readonly RoadmapResponse[] = [
  listed({
    id: "c0ffee00-0000-4000-8000-000000000021",
    slug: "choose-pharmacy",
    title: { en: "Choose Pharmacy", cy: "Dewis Fferyllfa" },
    published: false,
    family: MEDICINES,
    category: COMMUNITY,
    statusLabel: { en: "In discovery", cy: "Yn y cyfnod darganfod" },
    lastUpdated: "2025-01-14",
  }),
  listed({
    id: "c0ffee00-0000-4000-8000-000000000022",
    slug: "national-data-resource",
    title: { en: "National Data Resource", cy: null },
    published: false,
  }),
  listed({
    id: "c0ffee00-0000-4000-8000-000000000023",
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
  listed({
    id: "c0ffee00-0000-4000-8000-000000000024",
    slug: "welsh-clinical-portal",
    title: { en: "Welsh Clinical Portal", cy: null },
    family: SINGLE_RECORD,
    category: COMMUNITY,
  }),
]

const ALL_WALES = "c0ffee00-0000-4000-8000-000000000031"
const BETSI_CADWALADR = "c0ffee00-0000-4000-8000-000000000032"
const CARDIFF_AND_VALE = "c0ffee00-0000-4000-8000-000000000033"
const DIGITAL_HEALTH = "c0ffee00-0000-4000-8000-000000000034"
const PUBLIC_HEALTH_WALES = "c0ffee00-0000-4000-8000-000000000035"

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
 * The NHS Wales App's items, a shortened subset of the API's seeded ones
 * (`apps/api/tools/seed/roadmaps.py`) over this fake's organisations, in page order:
 * every placement, details whose Welsh outline matches the English, has fewer lines or
 * is missing, and tags by English name. The full-stack suite reads the seed's own.
 */
const NHS_WALES_APP_ITEMS: readonly RoadmapItemResponse[] = [
  item({
    id: "c0ffee00-0000-4000-8000-000000000101",
    placement: "recently-delivered",
    position: 0,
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
    position: 0,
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
    id: "c0ffee00-0000-4000-8000-000000000103",
    placement: "now",
    position: 1,
    title: {
      en: "Test results in the app",
      cy: "Canlyniadau profion yn yr ap",
    },
    phase: { en: "Alpha", cy: "Alffa" },
    details: {
      en: "Results arrive as soon as they are ready\n- Blood tests first\n-- Then scans and X-rays\n- A clinician's note with each result",
      cy: "Canlyniadau'n cyrraedd cyn gynted ag y byddant yn barod\n- Profion gwaed, sganiau a phelydrau-X\n- Nodyn gan glinigydd gyda phob canlyniad",
    },
    tags: [DATA_SHARING, PATIENT_SAFETY],
    organisationIds: [PUBLIC_HEALTH_WALES, ALL_WALES],
  }),
  item({
    id: "c0ffee00-0000-4000-8000-000000000104",
    placement: "next",
    position: 0,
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
    position: 0,
    title: { en: "Share data from wearable devices", cy: null },
  }),
  item({
    id: "c0ffee00-0000-4000-8000-000000000106",
    placement: "delivered-this-year",
    position: 0,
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
    position: 0,
    title: {
      en: "Video consultations in the app",
      cy: "Ymgynghoriadau fideo yn yr ap",
    },
  }),
]

/**
 * The Roadmaps API and its sign-in provider, faked in the browser for API mode's E2E
 * suite (STY-109 D20). One per browser context, so a tab it opens shares its session, as
 * a real cookie would. Its answers pass the contract's generated schemas
 * (`@roadmaps/api-types`) before they are sent, and anything the real API would refuse
 * (a sign-in body outside the contract, a signed-in call asserting no person or another
 * one, a route it doesn't serve) is a violation, which fails the test.
 */
export class FakeApi {
  /** The person the browser's session belongs to, or `null` with none. */
  signedIn: FakePerson | null = null
  /** Who the provider signs in next. */
  nextPerson: FakePerson = CARYS
  /** A refusal the provider's callback answers with, in place of signing in. */
  nextRefusal: Refusal | null = null
  /**
   * The sign-in providers the API enables (STY-123): the local mock provider, as the
   * API's own E2E setup enables. A sign-in with any other is a violation.
   */
  providers: readonly OidcProviderId[] = ["local_mock"]
  /** A session's idle limit, from each answer that sets it. */
  idleMs = 60 * MINUTE
  /** Each tenant's roadmaps, by slug: the API's answer to a person who holds it. */
  readonly roadmaps = new Map<string, readonly RoadmapResponse[]>([
    ["dhcw", DHCW_ROADMAPS],
  ])
  /** Each tenant's families, categories and organisations, by slug, as the API lists them. */
  readonly families = new Map([["dhcw", DHCW_FAMILIES]])
  readonly categories = new Map([["dhcw", DHCW_CATEGORIES]])
  readonly organisations = new Map([["dhcw", DHCW_ORGANISATIONS]])
  /**
   * Each roadmap's items, by its UUID, as the API lists them; a roadmap with none has
   * none. Read only through a tenant that lists the roadmap.
   */
  readonly items = new Map<string, readonly RoadmapItemResponse[]>([
    ["c0ffee00-0000-4000-8000-000000000023", NHS_WALES_APP_ITEMS],
  ])
  /** The `returnPath` each sign-in started with, in order. */
  readonly returnPaths: string[] = []
  readonly violations: string[] = []
  /** Each lists write's key, by tenant, with the request it was taken for. */
  private readonly listsWriteKeys = new Map<string, string>()
  /** Each publish or unpublish's key, by tenant, with the write it was taken for. */
  private readonly publishedStateKeys = new Map<string, string>()
  private signInAt = Date.now() - 5 * MINUTE
  private readonly pending = new Map<string, string>()
  /** Sign-ins started, so each gets its own `state`. */
  private signIns = 0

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

  async install(context: BrowserContext): Promise<void> {
    await context.route("**/api/v1/**", (route) => this.answer(route))
    await context.route(`${PROVIDER_ORIGIN}/**`, (route) =>
      this.provider(route),
    )
  }

  /**
   * Lists the roadmap at `slug` as one the person signed in may only read, as the API
   * answers a Viewer or a Product Lead not assigned to it (ADR-019, STY-139).
   */
  readOnly(slug: string, tenantSlug = "dhcw"): void {
    const roadmaps = this.roadmaps.get(tenantSlug) ?? []
    this.roadmaps.set(
      tenantSlug,
      roadmaps.map((roadmap) =>
        roadmap.slug === slug
          ? { ...roadmap, canEdit: false, canPublish: false }
          : roadmap,
      ),
    )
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
      idleExpiresAt: new Date(now + this.idleMs).toISOString(),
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
      case "POST /auth/extend":
        return this.signedInCall(route, request, () =>
          zExtendSessionResponse.parse(this.sessionTimes(Date.now())),
        )
      case "POST /auth/sign-out":
      case "POST /auth/sign-out-all":
        return this.signedInCall(route, request, () => {
          this.signedIn = null
          return zSignOutResponse.parse({ status: "ok" })
        })
      default: {
        const familyCall = /^PATCH \/tenants\/([^/]+)\/families\/([^/]+)$/.exec(
          call,
        )
        if (familyCall) {
          const [, slug = "", familyId = ""] = familyCall
          return this.changeFamily(
            route,
            request,
            decodeURIComponent(slug),
            decodeURIComponent(familyId),
          )
        }
        const stateCall =
          /^POST \/tenants\/([^/]+)\/roadmaps\/([^/]+)\/(publish|unpublish)$/.exec(
            call,
          )
        if (stateCall) {
          const [, slug = "", roadmapId = "", action = ""] = stateCall
          return this.setPublished(
            route,
            request,
            decodeURIComponent(slug),
            decodeURIComponent(roadmapId),
            action === "publish",
          )
        }
        const itemsCall =
          /^GET \/tenants\/([^/]+)\/roadmaps\/([^/]+)\/items$/.exec(call)
        if (itemsCall) {
          const [, slug = "", roadmapId = ""] = itemsCall
          return this.listItems(
            route,
            decodeURIComponent(slug),
            decodeURIComponent(roadmapId),
          )
        }
        const tenantCall =
          /^(GET|POST) \/tenants\/([^/]+)\/(roadmaps|families|categories|organisations)$/.exec(
            call,
          )
        const [, method, slug, list] = tenantCall ?? []
        const tenantSlug = decodeURIComponent(slug ?? "")
        if (method === "GET" && list === "roadmaps") {
          return this.listRoadmaps(route, tenantSlug)
        }
        if (method === "GET" && list === "families") {
          return this.listOf(route, tenantSlug, () =>
            zFamiliesResponse.parse({
              families: this.families.get(tenantSlug) ?? [],
            }),
          )
        }
        if (method === "GET" && list === "categories") {
          return this.listOf(route, tenantSlug, () =>
            zCategoriesResponse.parse({
              categories: this.categories.get(tenantSlug) ?? [],
            }),
          )
        }
        if (method === "GET" && list === "organisations") {
          return this.listOf(route, tenantSlug, () =>
            zOrganisationsResponse.parse({
              organisations: this.organisations.get(tenantSlug) ?? [],
            }),
          )
        }
        if (method === "POST" && list === "roadmaps") {
          return this.createRoadmap(route, request, tenantSlug)
        }
        if (method === "POST" && list === "families") {
          return this.addFamily(route, request, tenantSlug)
        }
        this.violations.push(`${call}: not a route this suite fakes`)
        return refuse(route, 404, "request.not_found")
      }
    }
  }

  /**
   * A tenant's roadmaps (STY-116), to a person who holds it, as a signed-in GET, which
   * asserts no person (D4).
   */
  private async listRoadmaps(route: Route, tenantSlug: string): Promise<void> {
    if ((await route.request().headerValue(PERSON_HEADER)) !== null) {
      this.violations.push("a GET asserted a person")
    }
    if (!this.signedIn) return refuse(route, 401, "auth.unauthenticated")
    const held = this.me(this.signedIn).memberships.some(
      (membership) => membership.tenantSlug === tenantSlug,
    )
    const roadmaps = this.roadmaps.get(tenantSlug)
    if (!held || !roadmaps) {
      this.violations.push(
        `roadmaps read from a tenant not held: ${tenantSlug}`,
      )
      return refuse(route, 404, "request.not_found")
    }
    return route.fulfill({ json: zRoadmapsResponse.parse({ roadmaps }) })
  }

  /**
   * A roadmap's items (STY-137), to any member, as a signed-in GET, which asserts no
   * person: at the roadmap's revision. A roadmap the tenant doesn't list, another
   * tenant's included, is `request.not_found`.
   */
  private async listItems(
    route: Route,
    tenantSlug: string,
    roadmapId: string,
  ): Promise<void> {
    if ((await route.request().headerValue(PERSON_HEADER)) !== null) {
      this.violations.push("a GET asserted a person")
    }
    if (!this.signedIn) return refuse(route, 401, "auth.unauthenticated")
    if (!this.membershipOf(this.signedIn, tenantSlug)) {
      this.violations.push(`items read from a tenant not held: ${tenantSlug}`)
      return refuse(route, 404, "request.not_found")
    }
    const roadmap = (this.roadmaps.get(tenantSlug) ?? []).find(
      ({ id }) => id === roadmapId,
    )
    if (!roadmap) return refuse(route, 404, "request.not_found")
    return route.fulfill({
      json: zRoadmapItemsResponse.parse({
        items: this.items.get(roadmapId) ?? [],
        revision: roadmap.revision,
      }),
    })
  }

  /**
   * One of a tenant's lists (STY-128, STY-131), to any member, as a signed-in GET,
   * which asserts no person.
   */
  private async listOf(
    route: Route,
    tenantSlug: string,
    answer: () => unknown,
  ): Promise<void> {
    if ((await route.request().headerValue(PERSON_HEADER)) !== null) {
      this.violations.push("a GET asserted a person")
    }
    if (!this.signedIn) return refuse(route, 401, "auth.unauthenticated")
    if (!this.membershipOf(this.signedIn, tenantSlug)) {
      this.violations.push(`lists read from a tenant not held: ${tenantSlug}`)
      return refuse(route, 404, "request.not_found")
    }
    return route.fulfill({ json: answer() })
  }

  /**
   * A new roadmap (STY-128), to a member whose role holds `roadmaps:create`: a body and
   * an `Idempotency-Key` the contract allows, as the signed-in person. Its short name's
   * address taken is `roadmap.short_name_taken`, a family or category not listed is
   * `roadmap.choice_not_listed`; otherwise it joins the tenant's roadmaps, not published.
   */
  private async createRoadmap(
    route: Route,
    request: Request,
    tenantSlug: string,
  ): Promise<void> {
    // In the API's order: the session and person, the tenant, the role, then the body.
    if (!(await this.assertsSignedInPerson(route, request))) return
    const membership = this.signedIn
      ? this.membershipOf(this.signedIn, tenantSlug)
      : undefined
    if (!membership) {
      this.violations.push(
        `a roadmap added to a tenant not held: ${tenantSlug}`,
      )
      return refuse(route, 404, "request.not_found")
    }
    if (!membership.permissions.includes("roadmaps:create")) {
      return refuse(route, 403, "authz.forbidden")
    }
    const body = zCreateRoadmapRequest.safeParse(request.postDataJSON())
    const key = await request.headerValue("idempotency-key")
    if (!body.success || key === null || !UUID.test(key)) {
      this.violations.push(`create body ${String(request.postData())}`)
      return refuse(route, 422, "request.invalid")
    }
    if (!UUID7.test(body.data.id)) {
      this.violations.push(`a roadmap id that is no UUIDv7: ${body.data.id}`)
      return refuse(route, 422, "request.invalid")
    }
    const roadmaps = this.roadmaps.get(tenantSlug) ?? []
    const { id, shortName, title, familyId, categoryId, productLead } =
      body.data
    const slug = slugOf(shortName)
    if (roadmaps.some((each) => each.slug === slug)) {
      return refuse(route, 409, "roadmap.short_name_taken")
    }
    const family = (this.families.get(tenantSlug) ?? []).find(
      (each) => each.id === familyId,
    )
    const category = (this.categories.get(tenantSlug) ?? []).find(
      (each) => each.id === categoryId,
    )
    const fields = [
      ...(familyId && !family ? ["familyId"] : []),
      ...(categoryId && !category ? ["categoryId"] : []),
    ]
    if (fields.length > 0) {
      return refuse(route, 409, "roadmap.choice_not_listed", {
        fields,
        items: [],
      })
    }
    const created = zRoadmapResponse.parse(
      listed({
        id,
        slug,
        shortName,
        title: { en: title.en, cy: title.cy ?? null },
        published: false,
        family: family ?? null,
        category: category ?? null,
        productLead: productLead ?? null,
      }),
    )
    this.roadmaps.set(tenantSlug, [...roadmaps, created])
    return route.fulfill({ status: 201, json: created })
  }

  /**
   * A roadmap published or unpublished, its state alone (STY-141), in the API's order:
   * a bodyless request, as the route's media-type guard allows; the session and person;
   * the tenant; the role's `roadmaps:publish`; an `Idempotency-Key` and a roadmap id
   * that are UUIDs; the roadmap, among the tenant's that are not retired; then the
   * caller's right to edit it, as `canEdit` answers it. A key sent again for the same
   * write answers the roadmap as it is now, and one taken for another is
   * `request.idempotency_conflict`. A roadmap already as asked is answered as it is, its
   * revision kept and no key taken; otherwise its state changes and its revision moves
   * on.
   */
  private async setPublished(
    route: Route,
    request: Request,
    tenantSlug: string,
    roadmapId: string,
    published: boolean,
  ): Promise<void> {
    const contentType = await request.headerValue("content-type")
    const body = request.postDataBuffer()
    const bytes = body?.length ?? 0
    if (contentType !== null || bytes > 0) {
      this.violations.push(
        `a publish or unpublish sent type ${contentType ?? "none"}, body ${String(bytes)} bytes`,
      )
      // The guard (`authz/guards.py`): JSON with no body passes, as the route reads none.
      const media = contentType?.split(";", 1)[0]?.trim().toLowerCase()
      if (media !== "application/json") {
        return refuse(route, 415, "request.unsupported_media_type")
      }
    }
    if (!(await this.assertsSignedInPerson(route, request))) return
    const person = this.signedIn
    const membership = person && this.membershipOf(person, tenantSlug)
    if (!person || !membership) {
      this.violations.push(
        `a roadmap published in a tenant not held: ${tenantSlug}`,
      )
      return refuse(route, 404, "request.not_found")
    }
    if (!membership.permissions.includes("roadmaps:publish")) {
      return refuse(route, 403, "authz.forbidden")
    }
    const key = await request.headerValue("idempotency-key")
    // The route's path and header parameters are UUIDs.
    if (key === null || !UUID.test(key) || !UUID.test(roadmapId)) {
      this.violations.push(
        `a publish or unpublish of ${roadmapId} keyed ${String(key)}`,
      )
      return refuse(route, 422, "request.invalid")
    }
    const roadmaps = this.roadmaps.get(tenantSlug) ?? []
    const roadmap = roadmaps.find(({ id }) => id === roadmapId)
    // Unknown or retired alike: the tenant's list holds neither.
    if (!roadmap) return refuse(route, 404, "request.not_found")
    if (!roadmap.canEdit) return refuse(route, 403, "authz.forbidden")
    const keyed = `${tenantSlug} ${key}`
    const write = `${published ? "publish" : "unpublish"} ${roadmapId} ${person.personId}`
    const kept = this.publishedStateKeys.get(keyed)
    if (kept !== undefined && kept !== write) {
      this.violations.push("a publish or unpublish key sent again for another")
      return refuse(route, 409, "request.idempotency_conflict")
    }
    if (kept !== undefined || roadmap.published === published) {
      return route.fulfill({ json: zRoadmapResponse.parse(roadmap) })
    }
    const written = zRoadmapResponse.parse({
      ...roadmap,
      published,
      revision: roadmap.revision + 1,
    })
    this.roadmaps.set(
      tenantSlug,
      roadmaps.map((each) => (each.id === roadmapId ? written : each)),
    )
    this.publishedStateKeys.set(keyed, write)
    return route.fulfill({ json: written })
  }

  /**
   * A new family (STY-132), to a member whose role holds `lists:edit`: a body and an
   * `Idempotency-Key` the contract allows, as the signed-in person, under a new UUIDv7
   * id. Its name in use, as the API folds names (trimmed, in any case), is
   * `family.name_taken`; otherwise it joins the tenant's families. A key sent again with
   * the same request answers the family as it is now.
   */
  private async addFamily(
    route: Route,
    request: Request,
    tenantSlug: string,
  ): Promise<void> {
    const write = await this.listsWrite(
      route,
      request,
      tenantSlug,
      zCreateFamilyRequest,
    )
    if (!write) return
    const { id, name, colour } = write.body
    if (!UUID7.test(id)) {
      this.violations.push(`a family id that is no UUIDv7: ${id}`)
      return refuse(route, 422, "request.invalid")
    }
    const families = this.families.get(tenantSlug) ?? []
    if (write.replay) {
      const found = families.find((family) => family.id === id)
      return found
        ? route.fulfill({ status: 201, json: found })
        : refuse(route, 404, "request.not_found")
    }
    if (families.some((family) => family.id === id)) {
      return refuse(route, 409, "request.idempotency_conflict")
    }
    const en = name.en.trim()
    if (families.some((family) => sameName(family.name.en, en))) {
      return refuse(route, 409, "family.name_taken")
    }
    const added = zRoadmapFamilyResponse.parse({
      id,
      name: { en, cy: name.cy?.trim() ?? null },
      colour,
    })
    this.families.set(tenantSlug, byName([...families, added]))
    write.keep()
    return route.fulfill({ status: 201, json: added })
  }

  /**
   * A family's new English name or colour (STY-132), to a member whose role holds
   * `lists:edit`, changing at least one field from its base. A family not listed is
   * `request.not_found`; a field changed since its base to another value is
   * `family.conflict`, naming its value now; a change already made answers the family,
   * keeping no key; a name in use by another family is `family.name_taken`. Its
   * roadmaps follow it. A key sent again with the same request
   * answers the family as it is now.
   */
  private async changeFamily(
    route: Route,
    request: Request,
    tenantSlug: string,
    familyId: string,
  ): Promise<void> {
    const write = await this.listsWrite(
      route,
      request,
      tenantSlug,
      zChangeFamilyRequest,
    )
    if (!write) return
    // The API's own checks, which the contract can't state: a UUID, and a field at least.
    if (!UUID.test(familyId) || (!write.body.nameEn && !write.body.colour)) {
      this.violations.push(
        `family change ${familyId} ${String(request.postData())}`,
      )
      return refuse(route, 422, "request.invalid")
    }
    const families = this.families.get(tenantSlug) ?? []
    const family = families.find(({ id }) => id === familyId)
    if (!family) return refuse(route, 404, "request.not_found")
    if (write.replay) return route.fulfill({ json: family })
    const nameEn = write.body.nameEn && {
      base: write.body.nameEn.base.trim(),
      value: write.body.nameEn.value.trim(),
    }
    const { colour } = write.body
    const conflicts = [
      ...(nameEn && ![nameEn.base, nameEn.value].includes(family.name.en)
        ? [{ field: "nameEn", current: family.name.en }]
        : []),
      ...(colour && ![colour.base, colour.value].includes(family.colour)
        ? [{ field: "colour", current: family.colour }]
        : []),
    ]
    if (conflicts.length > 0) {
      return refuse(route, 409, "family.conflict", { conflicts })
    }
    // A change already made writes nothing and keeps no key, so a retry is judged afresh.
    if (
      (!nameEn || nameEn.value === family.name.en) &&
      (!colour || colour.value === family.colour)
    ) {
      return route.fulfill({ json: family })
    }
    if (
      nameEn &&
      families.some(
        ({ id, name }) => id !== familyId && sameName(name.en, nameEn.value),
      )
    ) {
      return refuse(route, 409, "family.name_taken")
    }
    const changed = zRoadmapFamilyResponse.parse({
      ...family,
      name: { ...family.name, en: nameEn?.value ?? family.name.en },
      colour: colour?.value ?? family.colour,
    })
    this.families.set(
      tenantSlug,
      byName(families.map((each) => (each.id === familyId ? changed : each))),
    )
    this.roadmaps.set(
      tenantSlug,
      (this.roadmaps.get(tenantSlug) ?? []).map((roadmap) =>
        roadmap.family?.id === familyId
          ? { ...roadmap, family: changed }
          : roadmap,
      ),
    )
    write.keep()
    return route.fulfill({ json: changed })
  }

  /**
   * A lists write the API would take, as `mayEditLists` and the API's request model
   * check it: a body `schema` allows, with no field it doesn't declare, and an
   * `Idempotency-Key` that is a UUID. `replay` when the tenant's lists took the key for
   * this same request; the key used for another is `request.idempotency_conflict`.
   * `keep()` records the key once the write is made, as a refusal keeps none. `null`,
   * refused, otherwise.
   */
  private async listsWrite<T>(
    route: Route,
    request: Request,
    tenantSlug: string,
    schema: { safeParse: (data: unknown) => { success: boolean; data?: T } },
  ): Promise<{ body: T; replay: boolean; keep: () => void } | null> {
    if (!(await this.mayEditLists(route, request, tenantSlug))) return null
    const sent: unknown = request.postDataJSON()
    const body = schema.safeParse(sent)
    const key = await request.headerValue("idempotency-key")
    // The API's request models forbid a field they don't declare.
    if (
      !body.success ||
      !isDeepStrictEqual(body.data, sent) ||
      key === null ||
      !UUID.test(key)
    ) {
      this.violations.push(`lists write ${String(request.postData())}`)
      await refuse(route, 422, "request.invalid")
      return null
    }
    const keyed = `${tenantSlug} ${key}`
    const fingerprint = `${request.method()} ${request.url()} ${JSON.stringify(sent)}`
    const kept = this.listsWriteKeys.get(keyed)
    if (kept !== undefined && kept !== fingerprint) {
      this.violations.push(`a lists write key sent again for another write`)
      await refuse(route, 409, "request.idempotency_conflict")
      return null
    }
    return {
      body: body.data as T,
      replay: kept !== undefined,
      keep: () => {
        this.listsWriteKeys.set(keyed, fingerprint)
      },
    }
  }

  /**
   * Whether a lists write may go on, in the API's order: the session and person, the
   * tenant, then the role's `lists:edit`. Refused, and `false`, otherwise.
   */
  private async mayEditLists(
    route: Route,
    request: Request,
    tenantSlug: string,
  ): Promise<boolean> {
    if (!(await this.assertsSignedInPerson(route, request))) return false
    const membership = this.signedIn
      ? this.membershipOf(this.signedIn, tenantSlug)
      : undefined
    if (!membership) {
      this.violations.push(`lists changed in a tenant not held: ${tenantSlug}`)
      await refuse(route, 404, "request.not_found")
      return false
    }
    if (!membership.permissions.includes("lists:edit")) {
      await refuse(route, 403, "authz.forbidden")
      return false
    }
    return true
  }

  private membershipOf(person: FakePerson, tenantSlug: string) {
    return this.me(person).memberships.find(
      (membership) => membership.tenantSlug === tenantSlug,
    )
  }

  /** The enabled providers, as a public GET, which asserts no person (STY-123). */
  private async listProviders(route: Route): Promise<void> {
    if ((await route.request().headerValue(PERSON_HEADER)) !== null) {
      this.violations.push("a GET asserted a person")
    }
    return route.fulfill({
      json: zAuthProvidersResponse.parse({ providers: this.providers }),
    })
  }

  private async startSignIn(route: Route, request: Request): Promise<void> {
    const body = zSignInStartRequest.safeParse(request.postDataJSON())
    if (!body.success || !this.providers.includes(body.data.provider)) {
      this.violations.push(`sign-in body ${String(request.postData())}`)
      return refuse(route, 422, "request.invalid")
    }
    if ((await request.headerValue(PERSON_HEADER)) !== null) {
      this.violations.push("a sign-in asserted a person")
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

  /** A signed-in call: refused without a session, or asserting another person (D8). */
  private async signedInCall(
    route: Route,
    request: Request,
    answer: () => unknown,
  ): Promise<void> {
    if (!(await this.assertsSignedInPerson(route, request))) return
    return route.fulfill({ json: answer() })
  }

  /**
   * Whether a signed-in call may go on: refused, and `false`, without a session, or
   * asserting another person (D8).
   */
  private async assertsSignedInPerson(
    route: Route,
    request: Request,
  ): Promise<boolean> {
    if (!this.signedIn) {
      await refuse(route, 401, "auth.unauthenticated")
      return false
    }
    const asserted = await request.headerValue(PERSON_HEADER)
    if (asserted === null)
      this.violations.push("a signed-in call asserted no person")
    if (asserted !== this.signedIn.personId) {
      await refuse(route, 409, "auth.person_mismatch")
      return false
    }
    return true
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

function refuse(
  route: Route,
  status: number,
  code: ErrorCode,
  params: Record<string, unknown> = {},
): Promise<void> {
  return route.fulfill({
    status,
    json: zErrorResponse.parse({ code, detail: code, params }),
  })
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** RFC 9562's version 7, as the API's `UUID7` checks a new roadmap's id. */
const UUID7 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/**
 * A short name's address, as the API derives a roadmap's slug: accents folded, `a`–`z`
 * and digits kept, anything else one hyphen (the shared vectors in
 * `fixtures/short-names/vectors.json`).
 */
function slugOf(shortName: string): string {
  return shortName
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

/** Whether two family names are one, as the API folds them: trimmed, in any case. */
function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

/** Families as the API lists them: by English name (STY-128). */
function byName(
  families: FamiliesResponse["families"],
): FamiliesResponse["families"] {
  return [...families].sort((a, b) => a.name.en.localeCompare(b.name.en))
}

function redirect(route: Route, location: string): Promise<void> {
  return route.fulfill({ status: 302, headers: { location } })
}
