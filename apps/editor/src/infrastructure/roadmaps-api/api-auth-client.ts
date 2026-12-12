import {
  zAuthProvidersResponse,
  zExtendSessionResponse,
  zInvitationLookupRequest,
  zInvitationLookupResponse,
  zMeResponse,
  zSignInStartRequest,
  zSignInStartResponse,
  zSignOutResponse,
  type InvitationLookupResponse,
  type SignInStartResponse,
} from "@roadmaps/api-types"

import type { ApiSession, SignInProvider } from "@/domain/auth/api-session"
import {
  apiSessionOf,
  type ApiAuthClient,
  type AuthErrorCode,
  type AuthState,
  type SignInProviders,
} from "@/domain/auth/auth-client"
import type {
  InvitationPreview,
  RedeemInvitationRequest,
  RedeemOutcome,
} from "@/domain/auth/invitation"
import { AppError, isAppError, toAppError } from "@/lib/errors"
import { createExternalStore } from "@/lib/external-store"

import { ApiError } from "./api-error"
import type { ApiHttpClient } from "./api-http-client"
import { safeAuthorizationUrl } from "./authorization-url"
import { toApiSession } from "./to-api-session"
import { toLocalisedText } from "./to-localised-text"

/** The API ends a session this long after its last request (ADR-018). */
const IDLE_TIMEOUT_MS = 60 * 60_000

/** The API writes a session's activity at most this often, so the editor slides it no more. */
const ACTIVITY_THROTTLE_MS = 60_000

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

/** The lookup's answer as the editor's preview, its expiry as epoch ms. */
function toInvitationPreview(
  answer: InvitationLookupResponse,
): InvitationPreview {
  return {
    tenant: {
      slug: answer.tenant.slug,
      name: toLocalisedText(answer.tenant.name),
    },
    invitedBy:
      answer.invitedByKind === "person" ? answer.invitedByDisplayName : null,
    role: { name: answer.role.name, systemKey: answer.role.systemKey },
    provider: answer.provider,
    expiresAt: Date.parse(answer.expiresAt),
  }
}

/**
 * A redeeming sign-in the API refused because the invitation can't be used: any token
 * but a valid pending one's, or a provider it no longer enables (STY-112 D14). Read here,
 * so the UI never reads an error code (ADR-002, ADR-008).
 */
function isUnavailableInvitation(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.code === "invitation.unavailable" ||
      error.code === "auth.provider_not_enabled")
  )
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
  const store = createExternalStore<AuthState>({ status: "initializing" })
  const providersStore = createExternalStore<SignInProviders>({
    status: "loading",
  })
  /** The latest read of the providers; an older one's answer is ignored. */
  let latestProvidersRead = 0
  let confirmedPersonId: string | null = null
  /** The session last published, which an `expired` state keeps on screen. */
  let heldSession: ApiSession | null = null
  let expiryTimer: ReturnType<typeof setTimeout> | undefined
  let lastSlideAt = 0
  /** Changes whenever the tab signs out, so answers to calls sent before are ignored. */
  let generation = 0
  /** The latest session check; an older one's answer is ignored. */
  let latestCheck = 0
  /**
   * Changes whenever the API proves the session ended (a 401), so an extension sent
   * before cannot bring it back; the local timer's expiry, only advisory, leaves it (D14).
   */
  let provenEnded = 0
  /** Where an abandoned sign-in returns: `expired` keeps that session's page on screen. */
  let signInFrom: "ready" | "expired" = "ready"
  let extending = false
  let signingOut = false
  let disposed = false
  /** Session checks under way, and when the latest ended: a tab coming back waits for both. */
  let checking = 0
  let lastCheckEndedAt = Number.NEGATIVE_INFINITY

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
    heldSession = session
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

  /** `expired`, holding the session it was (ADR-018 Option 15). */
  function expired(lastError?: "sign-out-failed" | "session-check-failed") {
    return {
      status: "expired",
      ...(heldSession ? { session: heldSession } : {}),
      ...(lastError === undefined ? {} : { lastError }),
    } as const
  }

  function expire(): void {
    if (state().status === "connected") setState(expired())
  }

  /** The API answered 401: the session has ended, whatever the local timer says. */
  function endedByApi(): void {
    const current = state()
    if (current.status !== "connected" && current.status !== "expired") return
    provenEnded += 1
    // Plain `expired`: a failure it carried is outlived by the API's answer.
    if (current.status === "connected" || current.lastError) {
      setState(expired())
    }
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

  /**
   * The tab is signed out. A sign-out everywhere the API refused for a session already
   * ended (401) says so: it ended no other session (STY-109 S3).
   */
  function signedOut(lastError?: "sign-out-all-incomplete"): void {
    confirmedPersonId = null
    heldSession = null
    endSession(
      lastError === undefined
        ? { status: "ready" }
        : { status: "ready", lastError },
    )
  }

  /** Another person's session: once, however many calls report it (STY-109 D9). */
  function personMismatch(): void {
    const current = state()
    if (current.status === "ready" && current.lastError === "person-mismatch") {
      return
    }
    heldSession = null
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
    checking += 1
    try {
      // The API slides the session on this same-origin GET too, and its answer carries
      // the slid expiry, which `publishSession` takes: no activity to note here.
      const session = toApiSession(
        await http.get("/me", zMeResponse, { activity: false }),
      )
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
      const { status } = state()
      if (isSignedOutAnswer(error)) {
        // Nobody is signed in: a session ends, an abandoned sign-in returns where it
        // began, and a tab already signed out stays as it is.
        if (status === "connected" || status === "expired") endedByApi()
        else if (status === "connecting") {
          setState(signInFrom === "expired" ? expired() : { status: "ready" })
        } else if (status !== "ready") setState({ status: "ready" })
      } else if (status === "connected") {
        keepSession("session-check-failed")
      } else if (status === "expired") {
        // Kept, with what it holds on screen: the check said nothing about the session.
        setState(expired("session-check-failed"))
      } else {
        setState({ status: "error", error: "session-check-failed" })
      }
    } finally {
      checking -= 1
      lastCheckEndedAt = Date.now()
    }
  }

  async function refreshProviders(): Promise<void> {
    if (disposed) return
    const read = (latestProvidersRead += 1)
    const isCurrent = () => !disposed && read === latestProvidersRead
    providersStore.setSnapshot({ status: "loading" })
    let next: SignInProviders
    try {
      // Public: the sign-in page asks before anyone is signed in.
      const { providers } = await http.get(
        "/auth/providers",
        zAuthProvidersResponse,
        { access: "public", activity: false },
      )
      next =
        providers.length === 0
          ? { status: "unavailable" }
          : { status: "loaded", providers }
    } catch {
      next = { status: "unavailable" }
    }
    if (isCurrent()) providersStore.setSnapshot(next)
  }

  /**
   * The provider of the session the tab holds, expired, if the API still enables it: a
   * sign-in again needs no choice (STY-123).
   */
  function reusableProvider(): SignInProvider | undefined {
    const current = state()
    const providers = providersStore.getSnapshot()
    if (current.status !== "expired" || providers.status !== "loaded") return
    const held = heldSession?.provider
    return providers.providers.find(({ id }) => id === held)?.id
  }

  async function extendSession(): Promise<void> {
    const session = apiSessionOf(state())
    if (disposed || !session || extending) return
    extending = true
    const started = generation
    const proof = provenEnded
    try {
      const extended = await http.post("/auth/extend", zExtendSessionResponse, {
        access: "signed-in",
        activity: false,
      })
      const current = state()
      // The API extended it: that holds even if the local timer, which is only advisory,
      // expired it meanwhile (D14), but not over a sign-out, a mismatch or a 401 since.
      if (started !== generation || proof !== provenEnded) return
      if (current.status !== "connected" && current.status !== "expired") return
      lastSlideAt = Date.now()
      publishSession({
        ...(apiSessionOf(current) ?? session),
        idleExpiresAt: Date.parse(extended.idleExpiresAt),
        absoluteExpiresAt: Date.parse(extended.absoluteExpiresAt),
      })
    } catch (error) {
      // A person mismatch has already signed the tab out.
      if (started !== generation || state().status !== "connected") return
      if (isSignedOutAnswer(error)) endedByApi()
      else keepSession("session-check-failed")
    } finally {
      extending = false
    }
  }

  async function signIn(
    provider: SignInProvider,
    returnPath?: string,
  ): Promise<void> {
    const { status } = state()
    if (disposed || status === "initializing" || status === "connecting") return
    // A session check sent before now must not answer over the sign-in.
    latestCheck += 1
    signInFrom = status === "expired" ? "expired" : "ready"
    setState({ status: "connecting" })
    const started = generation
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
      if (started === generation && state().status === "connecting") {
        navigate(address)
      }
    } catch {
      if (started === generation && state().status === "connecting") {
        setState({ status: "error", error: "sign-in-failed" })
      }
    }
  }

  /**
   * An invitation's preview (STY-112 S1, D15). A token outside the contract's bounds is
   * refused here as the API would refuse it, unsent; the state is never touched.
   */
  async function lookupInvitation(
    token: string,
    { signal }: { readonly signal?: AbortSignal | undefined } = {},
  ): Promise<InvitationPreview> {
    const request = zInvitationLookupRequest.safeParse({ token })
    if (!request.success) {
      throw new AppError("not-found", {
        message: "The invitation token is not one the API could hold",
      })
    }
    // Public: the invitee is not signed in yet, or signed in as someone else.
    const answer = await http.post(
      "/invitations/lookup",
      zInvitationLookupResponse,
      { access: "public", activity: false, body: request.data, signal },
    )
    return toInvitationPreview(answer)
  }

  /**
   * Accepts an invitation with a redeeming sign-in (STY-112 S2, D14, D15), off the state:
   * whatever session the tab holds stays as it is until the provider's callback replaces
   * it. Held work goes (`beforeLeave`) only once the tab is certain to leave.
   */
  async function redeemInvitation({
    provider,
    token,
    returnPath,
    beforeLeave,
    signal,
  }: RedeemInvitationRequest): Promise<RedeemOutcome> {
    const body = zSignInStartRequest.safeParse({
      provider,
      purpose: "redeem",
      invitationToken: token,
      returnPath,
    })
    if (!body.success) return "unavailable"
    let started: SignInStartResponse
    try {
      started = await http.post("/auth/sign-in", zSignInStartResponse, {
        access: "public",
        body: body.data,
        signal,
      })
    } catch (error) {
      if (isUnavailableInvitation(error)) return "unavailable"
      throw toAppError(error)
    }
    const address = safeAuthorizationUrl(started.authorizationUrl, provider)
    // Let go of meanwhile: the person is no longer on the page they accepted from.
    signal?.throwIfAborted()
    beforeLeave?.()
    navigate(address)
    return "redirecting"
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
        { access: "signed-in", activity: false },
      )
      if (started === generation) signedOut()
    } catch (error) {
      // A person mismatch has already signed the tab out.
      if (started !== generation) return
      if (isSignedOutAnswer(error)) {
        signedOut(everywhere ? "sign-out-all-incomplete" : undefined)
        return
      }
      // The cookie may still be live: never pretend the session ended (D9).
      const current = state()
      if (current.status === "connected") keepSession("sign-out-failed")
      else if (current.status === "expired") {
        setState(expired("sign-out-failed"))
      }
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
      confirmedPersonId === null ||
      state().status === "connecting" ||
      checking > 0 ||
      Date.now() - lastCheckEndedAt < COMEBACK_COOLDOWN_MS
    ) {
      return
    }
    void refreshSession()
  }

  function onVisibilityChange(): void {
    // Timers are held back in background tabs: the clock is read before the API answers.
    expireIfDue()
    if (document.visibilityState === "visible") onComeBack()
  }

  /** A page restored from the back-forward cache may hold a sign-in it left for. */
  function onPageShow(event: PageTransitionEvent): void {
    if (!event.persisted) return
    if (state().status === "connecting") void refreshSession()
    else onComeBack()
  }

  document.addEventListener("visibilitychange", onVisibilityChange)
  window.addEventListener("focus", onComeBack)
  window.addEventListener("pageshow", onPageShow)
  void refreshSession()
  void refreshProviders()

  return {
    mode: "api",
    getSnapshot: state,
    subscribe: store.subscribe,
    getProviders: providersStore.getSnapshot,
    subscribeProviders: providersStore.subscribe,
    refreshProviders,

    connect() {
      if (state().status === "connected") {
        void extendSession()
        return
      }
      const provider = reusableProvider()
      if (provider === undefined) navigate(SIGN_IN_ADDRESS)
      else void signIn(provider)
    },
    disconnect() {
      void signOut(false)
    },
    reportUnauthenticated: endedByApi,

    signIn,
    refreshSession,
    extendSession,
    signOut: () => signOut(false),
    signOutAll: () => signOut(true),
    lookupInvitation,
    redeemInvitation,

    personId: () => confirmedPersonId,
    notePersonMismatch: personMismatch,
    noteActivity() {
      const session = apiSessionOf(state())
      const now = Date.now()
      if (!session || now - lastSlideAt < ACTIVITY_THROTTLE_MS) return
      lastSlideAt = now
      const idleExpiresAt = Math.min(
        now + IDLE_TIMEOUT_MS,
        session.absoluteExpiresAt,
      )
      if (idleExpiresAt <= session.idleExpiresAt) return
      // A call just succeeded on the session, so a failure it noted is outlived.
      publishSession({ ...session, idleExpiresAt })
    },
    dispose() {
      disposed = true
      generation += 1
      clearTimeout(expiryTimer)
      document.removeEventListener("visibilitychange", onVisibilityChange)
      window.removeEventListener("focus", onComeBack)
      window.removeEventListener("pageshow", onPageShow)
    },
  }
}
