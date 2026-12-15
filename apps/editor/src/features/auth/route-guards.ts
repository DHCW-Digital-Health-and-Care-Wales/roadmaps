import { error, redirect } from "@sveltejs/kit"

import { resolve } from "$app/paths"
import { heldApiSessionOf, isSignedOut } from "@/domain/auth/auth-client"
import {
  buildSearch,
  parseHashRouteUrl,
  type HashRouteUrlInput,
} from "@/lib/hash-route-url"

import { takeRoutedInvitationToken } from "./invitation-token"
import { returnPathOf, safeReturnPath, SIGNED_IN_PATH } from "./return-path"
import type { AppRouteContext } from "./route-context"

/**
 * Where each route lets a tab be, by mode and session (STY-109 D12, D14, D16): called from
 * SvelteKit 3 route `load` functions, and re-run via `refreshAll()` whenever the session
 * changes. They throw SvelteKit's `redirect` (always wrapped in `resolve(...)` so hash
 * routing stays in-app) or `error(404)`. While the startup session check is still
 * `initializing` in API mode, guards return non-blockingly so the root layout can render
 * `LoadingPage` / `SigningInPage` immediately and re-run them once auth settles. A tab
 * whose session expired stays where it is (ADR-018 Option 15), as does one whose session
 * check failed (its page shows Try again) or one leaving to sign in.
 */

interface GuardArgs {
  readonly context: AppRouteContext
  readonly url: HashRouteUrlInput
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

/**
 * Builds a hash-router URL (`#/...`) from an already-validated runtime pathname without
 * passing untrusted input through SvelteKit's route-ID `resolve()` template expander
 * (which interprets `[param]`, `[x+...]`, and `(group)` syntax).
 */
function hashHrefForPathname(pathname: string): string {
  const root = resolve("/")
  const suffix = pathname.startsWith("/") ? pathname.slice(1) : pathname
  return `${root}${suffix}`
}

export function validateSignInSearch(
  input: HashRouteUrlInput | URLSearchParams,
): SignInSearch {
  const params =
    input instanceof URLSearchParams
      ? input
      : parseHashRouteUrl(input).searchParams
  return {
    error: params.get("error") ?? undefined,
    returnTo: params.get("returnTo") ?? undefined,
  }
}

export function validateCallbackSearch(
  input: HashRouteUrlInput | URLSearchParams,
): CallbackSearch {
  const params =
    input instanceof URLSearchParams
      ? input
      : parseHashRouteUrl(input).searchParams
  return {
    returnTo: params.get("returnTo") ?? undefined,
  }
}

/** Navigates to a validated return path inside the hash router. */
function redirectTo(path: string): never {
  redirect(302, hashHrefForPathname(safeReturnPath(path)))
}

/** A page of the other mode's routes is no page here. */
function requireMode(context: AppRouteContext, mode: "sheets" | "api"): void {
  if (context.auth.mode !== mode) error(404, "Not found")
}

/** Sheets mode's flat routes, which API mode replaces with its tenant's (D12). */
export function sheetsOnly({ context }: Pick<GuardArgs, "context">): void {
  requireMode(context, "sheets")
}

/** A page for a signed-in person: signed out, it is sign-in, coming back here (D14). */
export function requireSignedIn({ context, url }: GuardArgs): void {
  requireMode(context, "api")
  const state = context.auth.getSnapshot()
  if (state.status === "initializing") return
  // A session check that couldn't answer stays, under its Try again card (D16).
  if (isSignedOut(state)) {
    const location = parseHashRouteUrl(url)
    const search = buildSearch({ returnTo: returnPathOf(location) })
    redirect(302, `${resolve("/(gate)/sign-in")}${search}`)
  }
}

/**
 * `/`: Sheets mode's roadmaps. In API mode, sign-in when signed out, otherwise the
 * person's first tenant, or "No organisation access" (the page itself) without one (D2,
 * D4, D12).
 */
export function routeHome({ context }: Pick<GuardArgs, "context">): void {
  if (context.auth.mode !== "api") return
  const state = context.auth.getSnapshot()
  if (state.status === "initializing") return
  if (isSignedOut(state)) {
    redirect(302, resolve("/(gate)/sign-in"))
  }
  const first = heldApiSessionOf(state)?.memberships[0]
  if (first) {
    redirect(302, resolve("/[tenantSlug]", { tenantSlug: first.tenantSlug }))
  }
}

/**
 * A tenant's workspace (`/[tenantSlug]/…`, ADR-019 Option 14): only for one of the
 * person's tenants. One the tab held that a fresh session check no longer lists is
 * let go of, with whatever the tab held for it, and the tab goes home (D14); one it never
 * held is no page.
 */
export function requireTenant({
  context,
  url,
  params,
}: GuardArgs & { readonly params: { readonly tenantSlug: string } }): void {
  requireSignedIn({ context, url })
  const state = context.auth.getSnapshot()
  if (state.status === "initializing") return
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
    redirect(302, resolve("/"))
  }
  error(404, "Not found")
}

/**
 * Sign-in (D11). Already signed in, it goes where the sign-in would have returned, unless
 * a refusal is to be read or it was opened to sign in again in a new tab.
 */
export function signInGate({ context, url }: GuardArgs): SignInSearch {
  requireMode(context, "api")
  const search = validateSignInSearch(url)
  const state = context.auth.getSnapshot()
  if (
    state.status === "connected" &&
    search.error === undefined &&
    search.returnTo !== SIGNED_IN_PATH
  ) {
    redirectTo(search.returnTo ?? "/")
  }
  return search
}

/**
 * The API's callback, `/auth/callback` (D7, D16): once the startup check has answered,
 * signed in goes to the validated `returnTo`; nobody signed in means the sign-in failed. A
 * check that couldn't answer stays, under its Try again card, keeping `returnTo`.
 */
export function callbackGate({ context, url }: GuardArgs): CallbackSearch {
  requireMode(context, "api")
  const search = validateCallbackSearch(url)
  const state = context.auth.getSnapshot()
  if (state.status === "connected") redirectTo(search.returnTo ?? "/")
  if (state.status === "ready") {
    const query = buildSearch({ error: "sign_in_failed" })
    redirect(302, `${resolve("/(gate)/sign-in")}${query}`)
  }
  return search
}

/** The new tab's "You're signed in" page (D11): signed out, it is sign-in. */
export function signedInGate({ context }: Pick<GuardArgs, "context">): void {
  requireMode(context, "api")
  const state = context.auth.getSnapshot()
  if (isSignedOut(state)) {
    redirect(302, resolve("/(gate)/sign-in"))
  }
}

/**
 * An invitation link's page, `/invitations/accept` (STY-112 D5, D15, D16). A token in its
 * address goes into memory and out of the address by a replacing redirect, before
 * anything waits, so the address bar holds no token while the session check answers and
 * the token-bearing address never settles as the router's location; in Sheets mode it is
 * dropped and the page is no page. Anyone may then see the page, once the check answers.
 */
export function invitationGate({ context, url }: GuardArgs): void {
  const parsed = parseHashRouteUrl(url)
  const taken = takeRoutedInvitationToken(parsed.href)
  if (taken) {
    if (context.auth.mode === "api") context.invitationToken.hold(taken.token)
    redirect(302, resolve("/(gate)/invitations/accept"))
  }
  requireMode(context, "api")
}
