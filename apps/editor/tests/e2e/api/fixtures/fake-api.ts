import {
  zAuthProvidersResponse,
  zCategoriesResponse,
  zErrorResponse,
  zExtendSessionResponse,
  zFamiliesResponse,
  zMeResponse,
  zOrganisationsResponse,
  zRoadmapItemsResponse,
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

/** The NHS Wales App's id, which its items are kept under. */
const NHS_WALES_APP = "c0ffee00-0000-4000-8000-000000000023"

/** The header a signed-in write asserts its person by (STY-107 D8). */
const PERSON_HEADER = "x-roadmaps-person-id"

/** A roadmap as the API lists it, with nothing optional unless `roadmap` gives it. */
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
    id: "c0ffee00-0000-4000-8000-000000000103",
    placement: "now",
    position: 2,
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

/** A tenant's list the editor reads, by the last segment of its path. */
const LISTS = {
  families: (api: FakeApi, tenantSlug: string) =>
    zFamiliesResponse.parse({ families: api.families.get(tenantSlug) ?? [] }),
  categories: (api: FakeApi, tenantSlug: string) =>
    zCategoriesResponse.parse({
      categories: api.categories.get(tenantSlug) ?? [],
    }),
  organisations: (api: FakeApi, tenantSlug: string) =>
    zOrganisationsResponse.parse({
      organisations: api.organisations.get(tenantSlug) ?? [],
    }),
} as const

/**
 * The Roadmaps API and its sign-in provider, stubbed in the browser for API mode's E2E
 * suite (STY-109 D20): the session, sign-in and its provider's callback, and a tenant's
 * reads, for the browser, clock, refusal and read-only states the real API cannot reach
 * on cue. One per browser context, so a tab it opens shares its session, as a real cookie
 * would. Its answers pass the contract's generated schemas (`@roadmaps/api-types`)
 * before they are sent. It serves no write: the API's writes, and the rules they keep,
 * are tested against the real API (`tests/e2e/full-stack/`). Any route it doesn't serve,
 * and anything the real API would refuse (a sign-in body outside the contract, a
 * signed-in call asserting no person, a GET asserting one), is a violation, which fails
 * the test.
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
   * Each roadmap's items, by its UUID, as the API lists them: in page order, each
   * placement's numbered from 1, as the database holds them. A roadmap with none has
   * none. Read only through a tenant that lists the roadmap.
   */
  readonly items = new Map<string, readonly RoadmapItemResponse[]>([
    [NHS_WALES_APP, NHS_WALES_APP_ITEMS],
  ])
  /** The `returnPath` each sign-in started with, in order. */
  readonly returnPaths: string[] = []
  readonly violations: string[] = []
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
    this.roadmaps.set(
      tenantSlug,
      (this.roadmaps.get(tenantSlug) ?? []).map((roadmap) =>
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
    }
    const read = /^GET \/tenants\/([^/]+)\/([a-z]+)(?:\/([^/]+)\/items)?$/.exec(
      call,
    )
    const [, slug = "", list = "", roadmapId] = read ?? []
    const tenantSlug = decodeURIComponent(slug)
    if (read && roadmapId !== undefined && list === "roadmaps") {
      return this.read(route, tenantSlug, () =>
        this.listItems(tenantSlug, decodeURIComponent(roadmapId)),
      )
    }
    if (read && roadmapId === undefined && list === "roadmaps") {
      return this.read(route, tenantSlug, () =>
        zRoadmapsResponse.parse({
          roadmaps: this.roadmaps.get(tenantSlug) ?? [],
        }),
      )
    }
    if (read && roadmapId === undefined && list in LISTS) {
      const answer = LISTS[list as keyof typeof LISTS]
      return this.read(route, tenantSlug, () => answer(this, tenantSlug))
    }
    this.violations.push(`${call}: not a route this suite fakes`)
    return refuse(route, 404, "request.not_found")
  }

  /**
   * A tenant's read, to a member, as a signed-in GET, which asserts no person (STY-107
   * D4): `answer`'s, or `request.not_found` when it finds nothing.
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
    const json = answer()
    return json === null
      ? refuse(route, 404, "request.not_found")
      : route.fulfill({ json })
  }

  /**
   * A roadmap's items (STY-137), at the roadmap's revision. A roadmap the tenant doesn't
   * list, another tenant's included, is `null`.
   */
  private listItems(tenantSlug: string, roadmapId: string): unknown {
    const roadmap = (this.roadmaps.get(tenantSlug) ?? []).find(
      ({ id }) => id === roadmapId,
    )
    if (!roadmap) return null
    return zRoadmapItemsResponse.parse({
      items: this.items.get(roadmapId) ?? [],
      revision: roadmap.revision,
    })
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

  /**
   * A signed-in call: refused without a session, or asserting another person (D8);
   * asserting none is a violation.
   */
  private async signedInCall(
    route: Route,
    request: Request,
    answer: () => unknown,
  ): Promise<void> {
    if (!this.signedIn) return refuse(route, 401, "auth.unauthenticated")
    const asserted = await request.headerValue(PERSON_HEADER)
    if (asserted === null) {
      this.violations.push("a signed-in call asserted no person")
    }
    if (asserted !== this.signedIn.personId) {
      return refuse(route, 409, "auth.person_mismatch")
    }
    return route.fulfill({ json: answer() })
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
