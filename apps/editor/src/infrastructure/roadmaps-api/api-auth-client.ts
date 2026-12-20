import {
  zExtendSessionResponse,
  zMeResponse,
  zSignInStartResponse,
  zSignOutResponse,
} from "@roadmaps/api-types"

import type { SignInProvider } from "@/domain/auth/api-session"
import { apiSessionOf, type ApiAuthClient } from "@/domain/auth/auth-client"

import {
  lookupApiInvitation,
  redeemApiInvitation,
} from "./api-auth/invitations"
import { createApiAuthProviders } from "./api-auth/providers"
import {
  createApiSessionStore,
  type SignOutScope,
} from "./api-auth/session-store"
import type { ApiHttpClient } from "./api-http-client"
import { safeAuthorizationUrl } from "./authorization-url"
import { toApiSession } from "./to-api-session"

/**
 * A tab coming back asks who is signed in at most this often (STY-109 D9): focus, a
 * visibility change and a page shown again often arrive together.
 */
const COMEBACK_COOLDOWN_MS = 3_000

/**
 * The sign-in page, as a hash-history address relative to the page, so it keeps the
 * page's own path: where `connect()` goes when it can't sign in again by itself.
 */
const SIGN_IN_ADDRESS = "#/sign-in"

export interface ApiAuthClientOptions {
  http: ApiHttpClient
  /**
   * Called when the tab treats itself as signed out: a confirmed sign-out, or another
   * person's session found in its place (D8). Drops the data fetched with the session.
   */
  onSignOut?: (() => void) | undefined
  /**
   * Leaves for the provider's sign-in, or for the sign-in page. Defaults to
   * `window.location.assign`.
   */
  navigate?: ((url: string) => void) | undefined
}

/** `ApiAuthClient`, with what only the composition root wires. */
export interface ApiAuthClientHandle extends ApiAuthClient {
  /**
   * The last person the API confirmed, for the HTTP client's person header. Kept through
   * expiry, failed checks and a mismatch; forgotten only on a confirmed sign-out (D13).
   */
  readonly personId: () => string | null
  /** The API refused a call for asserting another person (D8). */
  readonly notePersonMismatch: () => void
  /** A signed-in call succeeded: the API has slid the idle expiry (D10). */
  readonly noteActivity: () => void
  /** Stops timers and listeners and freezes the state. For tests and HMR. */
  readonly dispose: () => void
}

/**
 * `AuthClient` on the API's sign-in and server-side session (ADR-018). It never sees a
 * token: the session is an `HttpOnly` cookie, and the state comes from `GET /api/v1/me`,
 * asked once on start, beside `GET /api/v1/auth/providers` for the providers it may sign
 * in with (STY-123). Local expiry is advisory: only a 401 or a sign-out proves the API's
 * session has ended (D14).
 */
export function createApiAuthClient({
  http,
  onSignOut,
  navigate = (url) => {
    window.location.assign(url)
  },
}: ApiAuthClientOptions): ApiAuthClientHandle {
  const sessionStore = createApiSessionStore(onSignOut)
  const providers = createApiAuthProviders(http)
  let extending = false
  let signingOut = false
  /** Session checks under way, and when the latest ended: a tab coming back waits for both. */
  let checking = 0
  let lastCheckEndedAt = Number.NEGATIVE_INFINITY

  async function refreshSession(): Promise<void> {
    if (sessionStore.isDisposed()) return
    const check = sessionStore.startSessionCheck()
    checking += 1
    try {
      // The API slides the session on this same-origin GET too, and its answer carries
      // the slid expiry, which `applySessionCheck` takes: no activity to note here.
      const session = toApiSession(
        await http.get("/me", zMeResponse, { activity: false }),
      )
      sessionStore.applySessionCheck(check, session)
    } catch (error) {
      sessionStore.applySessionCheckFailure(check, error)
    } finally {
      checking -= 1
      lastCheckEndedAt = Date.now()
    }
  }

  /**
   * The provider of the session the tab holds, expired, if the API still enables it: a
   * sign-in again needs no choice (STY-123).
   */
  function reusableProvider(): SignInProvider | undefined {
    if (sessionStore.getSnapshot().status !== "expired") return undefined
    return providers.findEnabled(sessionStore.heldProvider())
  }

  async function extendSession(): Promise<void> {
    const session = apiSessionOf(sessionStore.getSnapshot())
    if (sessionStore.isDisposed() || !session || extending) return
    extending = true
    const call = sessionStore.startCall()
    try {
      const extended = await http.post("/auth/extend", zExtendSessionResponse, {
        access: "signed-in",
        activity: false,
      })
      sessionStore.applySessionExtension(call, session, {
        idleExpiresAt: Date.parse(extended.idleExpiresAt),
        absoluteExpiresAt: Date.parse(extended.absoluteExpiresAt),
      })
    } catch (error) {
      sessionStore.applySessionExtensionFailure(call, error)
    } finally {
      extending = false
    }
  }

  async function signIn(
    provider: SignInProvider,
    returnPath?: string,
  ): Promise<void> {
    const { status } = sessionStore.getSnapshot()
    if (
      sessionStore.isDisposed() ||
      status === "initializing" ||
      status === "connecting"
    ) {
      return
    }
    const call = sessionStore.beginSignIn()
    try {
      const { authorizationUrl } = await http.post(
        "/auth/sign-in",
        zSignInStartResponse,
        {
          access: "public",
          body:
            returnPath === undefined ? { provider } : { provider, returnPath },
        },
      )
      const address = safeAuthorizationUrl(authorizationUrl, provider)
      if (sessionStore.isConnecting(call)) navigate(address)
    } catch {
      sessionStore.failSignIn(call)
    }
  }

  async function signOut(scope: SignOutScope): Promise<void> {
    const { status } = sessionStore.getSnapshot()
    if (
      sessionStore.isDisposed() ||
      signingOut ||
      (status !== "connected" && status !== "expired")
    ) {
      return
    }
    signingOut = true
    const call = sessionStore.startCall()
    try {
      await http.post(
        scope === "everywhere" ? "/auth/sign-out-all" : "/auth/sign-out",
        zSignOutResponse,
        { access: "signed-in", activity: false },
      )
      sessionStore.completeSignOut(call)
    } catch (error) {
      sessionStore.applySignOutFailure(call, error, scope)
    } finally {
      signingOut = false
    }
  }

  /**
   * The tab is back in view: someone may have signed in or out in another tab meanwhile,
   * so while it knows a person it asks who is signed in now (STY-109 D9, ADR-018 Option
   * 15), unless a check is under way or one ended moments ago. A sign-in under way is
   * left alone: it is about to leave the page.
   */
  function onComeBack(): void {
    if (
      sessionStore.personId() === null ||
      sessionStore.getSnapshot().status === "connecting" ||
      checking > 0 ||
      Date.now() - lastCheckEndedAt < COMEBACK_COOLDOWN_MS
    ) {
      return
    }
    void refreshSession()
  }

  function onVisibilityChange(): void {
    // Timers are held back in background tabs: the clock is read before the API answers.
    sessionStore.expireIfDue()
    if (document.visibilityState === "visible") onComeBack()
  }

  /** A page restored from the back-forward cache may hold a sign-in it left for. */
  function onPageShow(event: PageTransitionEvent): void {
    if (!event.persisted) return
    if (sessionStore.getSnapshot().status === "connecting")
      void refreshSession()
    else onComeBack()
  }

  document.addEventListener("visibilitychange", onVisibilityChange)
  window.addEventListener("focus", onComeBack)
  window.addEventListener("pageshow", onPageShow)
  void refreshSession()
  void providers.refreshProviders()

  return {
    mode: "api",
    getSnapshot: sessionStore.getSnapshot,
    subscribe: sessionStore.subscribe,
    getProviders: providers.getProviders,
    subscribeProviders: providers.subscribeProviders,
    refreshProviders: providers.refreshProviders,

    connect() {
      if (sessionStore.getSnapshot().status === "connected") {
        void extendSession()
        return
      }
      const provider = reusableProvider()
      if (provider === undefined) navigate(SIGN_IN_ADDRESS)
      else void signIn(provider)
    },
    disconnect() {
      void signOut("this-tab")
    },
    reportUnauthenticated: sessionStore.endedByApi,

    signIn,
    refreshSession,
    extendSession,
    signOut: () => signOut("this-tab"),
    signOutAll: () => signOut("everywhere"),
    lookupInvitation: (token, options) =>
      lookupApiInvitation(http, token, options),
    redeemInvitation: (request) => redeemApiInvitation(http, navigate, request),

    personId: sessionStore.personId,
    notePersonMismatch: sessionStore.personMismatch,
    noteActivity: sessionStore.noteActivity,
    dispose() {
      sessionStore.dispose()
      providers.dispose()
      document.removeEventListener("visibilitychange", onVisibilityChange)
      window.removeEventListener("focus", onComeBack)
      window.removeEventListener("pageshow", onPageShow)
    },
  }
}
