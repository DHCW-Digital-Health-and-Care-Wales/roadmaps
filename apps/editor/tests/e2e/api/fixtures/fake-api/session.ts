import {
  zAuthProvidersResponse,
  zInvitationLookupRequest,
  zInvitationLookupResponse,
  zMeResponse,
  zSignInStartRequest,
  zSignInStartResponse,
  type InvitationLookupResponse,
  type MeResponse,
} from "@roadmaps/api-types"
import type { Request, Route } from "@playwright/test"

import { assertNoPersonHeader, MINUTE, redirect, refuse } from "./http"
import { DHCW_MEMBERSHIP, GARETH, type FakePerson } from "./people"

/** The fake provider's origin: loopback http, as the local mock provider's (STY-106). */
export const PROVIDER_ORIGIN = "http://127.0.0.1:9"

/** The refusals the API's callback sends back to sign-in (`STY-106` D9). */
export type Refusal =
  | "not_invited"
  | "person_disabled"
  | "entra_required"
  | "sign_in_cancelled"
  | "sign_in_failed"

/** The token of the one invitation this fake holds (`FakeApi.invite`). */
export const INVITATION_TOKEN = "fake-invitation-token-0123456789abcdefghijk"

/** The sign-in providers the API enables (STY-123): the local mock provider, as the API's own E2E setup enables. */
const PROVIDERS = zAuthProvidersResponse.parse({
  providers: [{ id: "local_mock", allowedEmailDomains: ["*.example"] }],
})

/** A session's idle limit, from each answer that sets it. */
const IDLE_MS = 60 * MINUTE

/** Builds `/me`'s schema-validated answer for `person` at `now`. */
export function buildMeResponse(
  person: FakePerson,
  signInAt: number,
  now: number,
): MeResponse {
  return zMeResponse.parse({
    personId: person.personId,
    displayName: person.displayName,
    identities: [
      {
        id: `${person.personId.slice(0, 8)}-0000-4000-8000-000000000001`,
        provider: "local_mock",
        email: person.email,
        lastSignInAt: new Date(signInAt).toISOString(),
        linkedAt: new Date(signInAt - 100 * MINUTE).toISOString(),
      },
    ],
    memberships: person.memberships ?? [DHCW_MEMBERSHIP],
    session: {
      idleExpiresAt: new Date(now + IDLE_MS).toISOString(),
      absoluteExpiresAt: new Date(signInAt + 600 * MINUTE).toISOString(),
      signedInAt: new Date(signInAt).toISOString(),
      provider: "local_mock" as const,
    },
  })
}

/**
 * Builds a schema-validated pending invitation to DHCW under `INVITATION_TOKEN`, as the
 * API's lookup previews it (STY-112).
 */
export function buildPendingInvitation(
  overrides: Partial<InvitationLookupResponse> = {},
): InvitationLookupResponse {
  return zInvitationLookupResponse.parse({
    tenant: { slug: DHCW_MEMBERSHIP.tenantSlug, name: DHCW_MEMBERSHIP.name },
    invitedByKind: "person",
    invitedByDisplayName: GARETH.displayName,
    role: { name: "Product Lead", systemKey: "product_lead" },
    provider: "local_mock",
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * MINUTE).toISOString(),
    ...overrides,
  })
}

/** The enabled providers, as a public GET, which asserts no person (STY-123). */
export async function listProvidersRoute(
  route: Route,
  violations: string[],
): Promise<void> {
  await assertNoPersonHeader(
    route.request(),
    violations,
    "a GET asserted a person",
  )
  return route.fulfill({ json: PROVIDERS })
}

/** A public lookup, by the token in its body (STY-112 S1): any unknown one is unavailable. */
export async function lookUpInvitationRoute(
  route: Route,
  request: Request,
  invitation: InvitationLookupResponse | null,
  violations: string[],
): Promise<void> {
  const body = zInvitationLookupRequest.safeParse(request.postDataJSON())
  if (!body.success) {
    violations.push(`lookup body ${String(request.postData())}`)
    return refuse(route, 422, "request.invalid")
  }
  await assertNoPersonHeader(request, violations, "a lookup asserted a person")
  return invitation && body.data.token === INVITATION_TOKEN
    ? route.fulfill({ json: invitation })
    : refuse(route, 404, "invitation.unavailable")
}

export interface SignInStartOptions {
  readonly pending: Map<string, string>
  readonly returnPaths: string[]
  readonly nextState: () => string
  readonly violations: string[]
}

export async function startSignInRoute(
  route: Route,
  request: Request,
  { pending, returnPaths, nextState, violations }: SignInStartOptions,
): Promise<void> {
  const body = zSignInStartRequest.safeParse(request.postDataJSON())
  if (
    !body.success ||
    !PROVIDERS.providers.some(({ id }) => id === body.data.provider)
  ) {
    violations.push(`sign-in body ${String(request.postData())}`)
    return refuse(route, 422, "request.invalid")
  }
  await assertNoPersonHeader(request, violations, "a sign-in asserted a person")
  if (body.data.purpose === "redeem") {
    violations.push("a redeeming sign-in, which runs only in full-stack/")
    return refuse(route, 422, "request.invalid")
  }
  const state = nextState()
  const { returnPath } = body.data
  pending.set(state, returnPath)
  returnPaths.push(returnPath)
  return route.fulfill({
    json: zSignInStartResponse.parse({
      authorizationUrl: `${PROVIDER_ORIGIN}/authorize?state=${state}`,
    }),
  })
}

export interface ProviderCallbackOptions {
  readonly appUrl: string
  readonly pending: Map<string, string>
  readonly takeRefusal: () => Refusal | null
  readonly signInNextPerson: () => void
  readonly violations: string[]
}

/** The provider signs `nextPerson` in, or refuses, and sends the tab back (STY-106 D9). */
export function providerCallbackRoute(
  route: Route,
  {
    appUrl,
    pending,
    takeRefusal,
    signInNextPerson,
    violations,
  }: ProviderCallbackOptions,
): Promise<void> {
  const state = new URL(route.request().url()).searchParams.get("state") ?? ""
  const returnPath = pending.get(state)
  if (returnPath === undefined) {
    violations.push("the provider was reached with no sign-in started")
    return route.abort()
  }
  pending.delete(state)
  const refusal = takeRefusal()
  if (refusal) {
    return redirect(route, `${appUrl}#/sign-in?error=${refusal}`)
  }
  signInNextPerson()
  const query =
    returnPath === "/" ? "" : `?returnTo=${encodeURIComponent(returnPath)}`
  return redirect(route, `${appUrl}#/auth/callback${query}`)
}
