import {
  zErrorResponse,
  zExtendSessionResponse,
  zMeResponse,
  zSignInStartRequest,
  zSignInStartResponse,
  zSignOutResponse,
  type ErrorCode,
  type MeResponse,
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
  nameEn: "Digital Health and Care Wales",
  nameCy: "Iechyd a Gofal Digidol Cymru",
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
  /** A session's idle limit, from each answer that sets it. */
  idleMs = 60 * MINUTE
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
      default:
        this.violations.push(`${call}: not a route this suite fakes`)
        return refuse(route, 404, "request.not_found")
    }
  }

  private async startSignIn(route: Route, request: Request): Promise<void> {
    const body = zSignInStartRequest.safeParse(request.postDataJSON())
    if (!body.success || body.data.provider !== "local_mock") {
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
