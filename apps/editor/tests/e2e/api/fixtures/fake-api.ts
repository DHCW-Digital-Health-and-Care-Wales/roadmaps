import {
  zAuthProvidersResponse,
  zErrorResponse,
  zExtendSessionResponse,
  zMeResponse,
  zRoadmapsResponse,
  zSignInStartRequest,
  zSignInStartResponse,
  zSignOutResponse,
  type ErrorCode,
  type MeResponse,
  type OidcProviderId,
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
  permissions: ["roadmaps:edit", "roadmaps:publish"],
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
        const tenant = /^GET \/tenants\/([^/]+)\/roadmaps$/.exec(call)?.[1]
        if (tenant !== undefined) {
          return this.listRoadmaps(route, decodeURIComponent(tenant))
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
    if (!this.signedIn) return refuse(route, 401, "auth.unauthenticated")
    const asserted = await request.headerValue(PERSON_HEADER)
    if (asserted === null)
      this.violations.push("a signed-in call asserted no person")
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
