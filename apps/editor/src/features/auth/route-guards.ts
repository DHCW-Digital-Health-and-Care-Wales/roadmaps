import { notFound, redirect } from "@tanstack/react-router"

import {
  apiSessionOf,
  type AuthState,
  heldApiSessionOf,
  isSignedOut,
} from "@/domain/auth/auth-client"
import type { KeptSearch, OpenedAddress } from "@/features/search/kept-search"

import { INVITATION_PATH, takeRoutedInvitationToken } from "./invitation-token"
import { returnPathOf, safeReturnPath, SIGNED_IN_PATH } from "./return-path"
import { type AppRouteContext, settledAuthState } from "./route-context"

/**
 * Where each route lets a tab be, by mode and session (STY-109 D12, D14, D16): called from
 * the routes' `beforeLoad`, and run again whenever the session changes, since the router
 * is invalidated then. They throw the router's `redirect` or `notFound`, and wait out the
 * startup session check first. A tab whose session expired stays where it is (ADR-018
 * Option 15), as does one whose session check failed (its page shows Try again) or one
 * leaving to sign in.
 */

interface GuardArgs {
  readonly context: AppRouteContext
  readonly location: OpenedAddress
  /** Aborted once the tab has gone elsewhere, or started the page again. */
  readonly abortController: AbortController
}

/** What a guard of a page that may come before or after a sign-in is given. */
type GateArgs = Pick<GuardArgs, "context" | "abortController">

/**
 * The settled state, or `null` where the tab has gone elsewhere meanwhile: the router
 * ignores what such a guard throws, and the kept search is the next page's by then.
 */
async function stateIfHere({
  context,
  abortController,
}: GateArgs): Promise<AuthState | null> {
  const state = await settledAuthState(context.auth)
  return abortController.signal.aborted ? null : state
}

/** The search a sign-in page reads: a refusal's code and where to return. */
export interface SignInSearch {
  readonly error?: string | undefined
  readonly returnTo?: string | undefined
}

/** The callback's search: where to return, untrusted until `safeReturnPath` reads it. */
export interface CallbackSearch {
  readonly returnTo?: string | undefined
}

/** A search value as a string, or nothing: the router may parse `?x=1` as a number. */
function searchString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined
}

export function validateSignInSearch(
  search: Record<string, unknown>,
): SignInSearch {
  return {
    // A value that is no string (`?error=1`) is still an error, just not one it knows.
    error:
      search.error === undefined
        ? undefined
        : (searchString(search.error) ?? "unknown"),
    returnTo: searchString(search.returnTo),
  }
}

export function validateCallbackSearch(
  search: Record<string, unknown>,
): CallbackSearch {
  return { returnTo: searchString(search.returnTo) }
}

/**
 * Navigates to a validated return path, or the `search` kept for it. The router's `to`
 * names its routes, and a validated path is one of them at runtime, so it is typed as the
 * home route's.
 */
function redirectTo(
  path: string,
  search: ReturnType<KeptSearch["find"]>,
): never {
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- the router's redirect
  throw redirect(search ?? { to: path as "/" })
}

/** A page of the other mode's routes is no page here. */
function requireMode(context: AppRouteContext, mode: "sheets" | "api"): void {
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- the router's notFound
  if (context.auth.mode !== mode) throw notFound()
}

/** Sheets mode's flat routes, which API mode replaces with its tenant's (D12). */
export function sheetsOnly({ context }: Pick<GuardArgs, "context">): void {
  requireMode(context, "sheets")
}

/**
 * A page for a signed-in person: signed out, it is sign-in, coming back here (D14), with a
 * results page's search kept in the tab until then (STY-321).
 */
export async function requireSignedIn(args: GuardArgs): Promise<void> {
  const { context, location } = args
  requireMode(context, "api")
  const state = await stateIfHere(args)
  if (!state) return
  // A session check that couldn't answer stays, under its Try again card (D16).
  if (isSignedOut(state)) {
    context.keptSearch.keep(location)
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- the router's redirect
    throw redirect({
      to: "/sign-in",
      search: { returnTo: returnPathOf(location) },
    })
  }
  const session = heldApiSessionOf(state)
  if (session) context.keptSearch.arrive(location, session.personId)
}

/**
 * `/`: Sheets mode's roadmaps. In API mode, sign-in when signed out, otherwise the
 * person's first tenant, or "No organisation access" (the page itself) without one (D2,
 * D4, D12).
 */
export async function routeHome(args: GateArgs): Promise<void> {
  const { context } = args
  if (context.auth.mode !== "api") return
  const state = await stateIfHere(args)
  if (!state) return
  if (isSignedOut(state)) {
    context.keptSearch.forget()
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- the router's redirect
    throw redirect({ to: "/sign-in" })
  }
  const first = heldApiSessionOf(state)?.memberships[0]
  if (first) {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- the router's redirect
    throw redirect({
      to: "/$tenantSlug",
      params: { tenantSlug: first.tenantSlug },
    })
  }
}

/**
 * A tenant's workspace (`/$tenantSlug/…`, ADR-019 Option 14): only for one of the
 * person's tenants. One the tab held that a fresh session check no longer lists is
 * let go of, with whatever the tab held for it, and the tab goes home (D14); one it never
 * held is no page.
 */
export async function requireTenant({
  params,
  ...args
}: GuardArgs & { readonly params: { readonly tenantSlug: string } }) {
  await requireSignedIn(args)
  const { context } = args
  const state = context.auth.getSnapshot()
  const session = heldApiSessionOf(state)
  if (!session) return
  const { tenantSlug } = params
  if (session.memberships.some((each) => each.tenantSlug === tenantSlug)) {
    if (state.status === "connected") context.heldState.holdTenant(tenantSlug)
    return
  }
  if (
    state.status === "connected" &&
    context.heldState.getSnapshot().tenants.has(tenantSlug)
  ) {
    context.heldState.discard("tenant-removed", tenantSlug)
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- the router's redirect
    throw redirect({ to: "/" })
  }
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- the router's notFound
  throw notFound()
}

/**
 * Sign-in (D11). Already signed in, it goes where the sign-in would have returned, unless
 * a refusal is to be read or it was opened to sign in again in a new tab. A refusal, or
 * coming back here with a sign-in started, ends that sign-in, and the search kept for it
 * goes (STY-321 S4), as it does at another sign-in page than its own; one that is still
 * leaving, or couldn't start, keeps it.
 */
export async function signInGate({
  search,
  location,
  ...args
}: GateArgs & Pick<GuardArgs, "location"> & { readonly search: SignInSearch }) {
  const { context } = args
  requireMode(context, "api")
  const state = await stateIfHere(args)
  if (!state) return
  const isLeaving = state.status === "connecting" || state.status === "error"
  if (search.error !== undefined) context.keptSearch.forget()
  else context.keptSearch.atSignIn(location.state, !isLeaving)
  if (
    state.status === "connected" &&
    search.error === undefined &&
    search.returnTo !== SIGNED_IN_PATH
  ) {
    const path = safeReturnPath(search.returnTo ?? "/")
    const session = apiSessionOf(state)
    redirectTo(path, session && context.keptSearch.find(path, session.personId))
  }
}

/**
 * The API's callback, `/auth/callback` (D7, D16): once the startup check has answered,
 * signed in goes to the validated `returnTo`, with the search kept for it, if any
 * (STY-321); nobody signed in means the sign-in failed. A check that couldn't answer stays,
 * under its Try again card, keeping `returnTo`.
 */
export async function callbackGate({
  search,
  ...args
}: GateArgs & { readonly search: CallbackSearch }) {
  const { context } = args
  requireMode(context, "api")
  const state = await stateIfHere(args)
  if (!state) return
  if (state.status === "connected") {
    const path = safeReturnPath(search.returnTo ?? "/")
    const session = apiSessionOf(state)
    redirectTo(
      path,
      session && context.keptSearch.findAfterSignIn(path, session.personId),
    )
  }
  if (state.status === "ready") {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- the router's redirect
    throw redirect({ to: "/sign-in", search: { error: "sign_in_failed" } })
  }
}

/** The new tab's "You're signed in" page (D11): signed out, it is sign-in. */
export async function signedInGate(args: GateArgs): Promise<void> {
  const { context } = args
  requireMode(context, "api")
  const state = await stateIfHere(args)
  if (state && isSignedOut(state)) {
    context.keptSearch.forget()
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- the router's redirect
    throw redirect({ to: "/sign-in" })
  }
}

/**
 * An invitation link's page, `/invitations/accept` (STY-112 D5, D15, D16). A token in its
 * address goes into memory and out of the address by a replacing redirect, before
 * anything waits, so the address bar holds no token while the session check answers and
 * the token-bearing address never settles as the router's location; in Sheets mode it is
 * dropped and the page is no page. Anyone may then see the page, once the check answers.
 */
export async function invitationGate({
  context,
  location,
}: Pick<GuardArgs, "context"> & {
  readonly location: { readonly href: string }
}): Promise<void> {
  const taken = takeRoutedInvitationToken(location.href)
  if (taken) {
    if (context.auth.mode === "api") context.invitationToken.hold(taken.token)
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- the router's redirect
    throw redirect({ to: INVITATION_PATH, replace: true })
  }
  requireMode(context, "api")
  await settledAuthState(context.auth)
}
