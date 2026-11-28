import {
  type OidcProviderId,
  zExtendSessionResponse,
  zMeResponse,
  zSignInStartResponse,
  zSignOutResponse,
} from "@roadmaps/api-types"

import type { ApiSession } from "@/domain/auth/api-session"
import {
  apiSessionOf,
  type ApiAuthClient,
  type AuthErrorCode,
  type AuthState,
} from "@/domain/auth/auth-client"
import { AppError, isAppError } from "@/lib/errors"
import { createExternalStore } from "@/lib/external-store"

import type { ApiHttpClient } from "./api-http-client"
import { toApiSession } from "./api-session"

/** The API ends a session this long after its last request (ADR-018). */
const IDLE_TIMEOUT_MS = 60 * 60_000

/** The API writes a session's activity at most this often, so the editor slides it no more. */
const ACTIVITY_THROTTLE_MS = 60_000

export interface ApiAuthClientOptions {
  http: ApiHttpClient
  /** The provider `signIn()` starts (`VITE_AUTH_PROVIDER`). */
  provider: OidcProviderId
  /**
   * Called when the tab treats itself as signed out: a confirmed sign-out, or another
   * person's session found in its place (D8). Drops the data fetched with the session.
   */
  onSignOut?: (() => void) | undefined
  /** Leaves for the provider's sign-in. Defaults to `window.location.assign`. */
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
 * asked once on start. Local expiry is advisory: only a 401 or a sign-out proves the
 * API's session has ended (D14).
 */
export function createApiAuthClient({
  http,
  provider,
  onSignOut,
  navigate = (url) => {
    window.location.assign(url)
  },
}: ApiAuthClientOptions): ApiAuthClientHandle {
  const store = createExternalStore<AuthState>({ status: "initializing" })
  let confirmedPersonId: string | null = null
  let expiryTimer: ReturnType<typeof setTimeout> | undefined
  let lastSlideAt = 0
  /** Changes whenever the tab signs out, so answers to calls sent before are ignored. */
  let generation = 0
  /** The latest session check; an older one's answer is ignored. */
  let latestCheck = 0
  let extending = false
  let signingOut = false
  let disposed = false

  const state = store.getSnapshot
  function setState(next: AuthState): void {
    if (disposed) return
    if (next.status !== "connected") clearTimeout(expiryTimer)
    store.setSnapshot(next)
  }

  function publishSession(
    session: ApiSession,
    lastError?: AuthErrorCode,
  ): void {
    if (disposed) return
    confirmedPersonId = session.personId
    const expiresAt = Math.min(session.idleExpiresAt, session.absoluteExpiresAt)
    clearTimeout(expiryTimer)
    expiryTimer = setTimeout(expire, expiresAt - Date.now())
    setState({
      status: "connected",
      expiresAt,
      session,
      ...(lastError === undefined ? {} : { lastError }),
    })
  }

  /** A connected session carries on, noting why the latest action didn't succeed. */
  function keepSession(lastError: AuthErrorCode): void {
    const session = apiSessionOf(state())
    if (session) publishSession(session, lastError)
  }

  function expire(): void {
    if (state().status === "connected") setState({ status: "expired" })
  }

  /** Timers are throttled in background tabs and paused in sleep: check the clock. */
  function expireIfDue(): void {
    const current = state()
    if (current.status === "connected" && Date.now() >= current.expiresAt) {
      expire()
    }
  }

  /** The tab no longer belongs to a session: its data goes with it. */
  function endSession(next: AuthState): void {
    generation += 1
    setState(next)
    onSignOut?.()
  }

  function signedOut(): void {
    confirmedPersonId = null
    endSession({ status: "ready" })
  }

  function personMismatch(): void {
    endSession({ status: "ready", lastError: "person-mismatch" })
  }

  function isSignedOutAnswer(error: unknown): boolean {
    return isAppError(error) && error.status === 401
  }

  async function refreshSession(): Promise<void> {
    if (disposed) return
    const check = (latestCheck += 1)
    const started = generation
    const isCurrent = () =>
      !disposed && check === latestCheck && started === generation
    try {
      const session = toApiSession(await http.get("/me", zMeResponse))
      if (!isCurrent()) return
      if (
        confirmedPersonId !== null &&
        session.personId !== confirmedPersonId
      ) {
        personMismatch()
      } else {
        lastSlideAt = Date.now()
        publishSession(session)
      }
    } catch (error) {
      if (!isCurrent()) return
      if (isSignedOutAnswer(error)) {
        if (state().status === "connected") expire()
        else setState({ status: confirmedPersonId ? "expired" : "ready" })
      } else if (state().status === "connected") {
        keepSession("session-check-failed")
      } else {
        setState({ status: "error", error: "session-check-failed" })
      }
    }
  }

  async function extendSession(): Promise<void> {
    const session = apiSessionOf(state())
    if (disposed || !session || extending) return
    extending = true
    const started = generation
    try {
      const extended = await http.post("/auth/extend", zExtendSessionResponse, {
        access: "signed-in",
      })
      const current = apiSessionOf(state())
      if (started !== generation || !current) return
      lastSlideAt = Date.now()
      publishSession({
        ...current,
        idleExpiresAt: Date.parse(extended.idleExpiresAt),
        absoluteExpiresAt: Date.parse(extended.absoluteExpiresAt),
      })
    } catch (error) {
      // A person mismatch has already signed the tab out.
      if (started !== generation || state().status !== "connected") return
      if (isSignedOutAnswer(error)) expire()
      else keepSession("session-check-failed")
    } finally {
      extending = false
    }
  }

  async function signIn(): Promise<void> {
    const { status } = state()
    if (disposed || status === "initializing" || status === "connecting") return
    setState({ status: "connecting" })
    const started = generation
    try {
      const { authorizationUrl } = await http.post(
        "/auth/sign-in",
        zSignInStartResponse,
        { access: "public", body: { provider } },
      )
      const address = safeAuthorizationUrl(authorizationUrl, provider)
      if (started === generation && state().status === "connecting") {
        navigate(address)
      }
    } catch {
      if (started === generation && state().status === "connecting") {
        setState({ status: "error", error: "sign-in-failed" })
      }
    }
  }

  async function signOut(everywhere: boolean): Promise<void> {
    const { status } = state()
    if (
      disposed ||
      signingOut ||
      (status !== "connected" && status !== "expired")
    ) {
      return
    }
    signingOut = true
    const started = generation
    try {
      await http.post(
        everywhere ? "/auth/sign-out-all" : "/auth/sign-out",
        zSignOutResponse,
        { access: "signed-in" },
      )
      if (started === generation) signedOut()
    } catch (error) {
      // A person mismatch has already signed the tab out.
      if (started !== generation) return
      if (isSignedOutAnswer(error)) {
        signedOut()
        return
      }
      // The cookie may still be live: never pretend the session ended (D9).
      const current = state()
      if (current.status === "connected") keepSession("sign-out-failed")
      else if (current.status === "expired") {
        setState({ status: "expired", lastError: "sign-out-failed" })
      }
    } finally {
      signingOut = false
    }
  }

  /** A page restored from the back-forward cache may hold a sign-in it left for. */
  function onPageShow(event: PageTransitionEvent): void {
    if (event.persisted && state().status === "connecting") {
      void refreshSession()
    }
  }

  document.addEventListener("visibilitychange", expireIfDue)
  window.addEventListener("pageshow", onPageShow)
  void refreshSession()

  return {
    mode: "api",
    getSnapshot: state,
    subscribe: store.subscribe,

    connect() {
      if (state().status === "connected") void extendSession()
      else void signIn()
    },
    disconnect() {
      void signOut(false)
    },
    reportUnauthenticated: expire,

    signIn,
    refreshSession,
    extendSession,
    signOut: () => signOut(false),
    signOutAll: () => signOut(true),

    personId: () => confirmedPersonId,
    notePersonMismatch: personMismatch,
    noteActivity() {
      const session = apiSessionOf(state())
      const now = Date.now()
      if (!session || now - lastSlideAt < ACTIVITY_THROTTLE_MS) return
      lastSlideAt = now
      const idleExpiresAt = Math.max(
        session.idleExpiresAt,
        Math.min(now + IDLE_TIMEOUT_MS, session.absoluteExpiresAt),
      )
      const current = state()
      publishSession(
        { ...session, idleExpiresAt },
        current.status === "connected" ? current.lastError : undefined,
      )
    },
    dispose() {
      disposed = true
      generation += 1
      clearTimeout(expiryTimer)
      document.removeEventListener("visibilitychange", expireIfDue)
      window.removeEventListener("pageshow", onPageShow)
    },
  }
}

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"])

/**
 * The provider's sign-in address, if the editor may leave for it: https, or loopback
 * http for the local mock provider, and never one with credentials (D14). Otherwise
 * throws `invalid-response`.
 */
function safeAuthorizationUrl(value: string, provider: OidcProviderId): string {
  const url = URL.canParse(value) ? new URL(value) : undefined
  const allowed =
    url?.username === "" &&
    url.password === "" &&
    (url.protocol === "https:" ||
      (provider === "local_mock" &&
        url.protocol === "http:" &&
        LOOPBACK_HOSTS.has(url.hostname)))
  if (!allowed) {
    throw new AppError("invalid-response", {
      message: "The sign-in address is not one the editor may leave for",
    })
  }
  return value
}
