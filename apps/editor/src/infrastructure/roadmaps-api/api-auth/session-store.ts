import type { ApiSession, IdentityProvider } from "@/domain/auth/api-session"
import {
  apiSessionOf,
  type AuthErrorCode,
  type AuthState,
} from "@/domain/auth/auth-client"
import { isAppError } from "@/lib/errors"
import { createExternalStore } from "@/lib/external-store"

/** The API ends a session this long after its last request (ADR-018). */
const IDLE_TIMEOUT_MS = 60 * 60_000

/** The API writes a session's activity at most this often, so the editor slides it no more. */
const ACTIVITY_THROTTLE_MS = 60_000

type SessionFailureCode = "sign-out-failed" | "session-check-failed"

export type SignOutScope = "this-tab" | "everywhere"

interface SessionExpiryBounds {
  readonly idleExpiresAt: number
  readonly absoluteExpiresAt: number
}

/**
 * Opaque stale-answer fence captured when an extension, sign-in or sign-out starts:
 * encapsulates `generation`, `provenEnded` and disposal so callers never read counters.
 */
interface SessionCallFence {
  /** True while the tab has not signed out, mismatched or been disposed since start. */
  readonly isCurrent: () => boolean
  /** True while `isCurrent()` holds and no API 401 has ended the session since start. */
  readonly isUnprovenSince: () => boolean
}

/** Opaque stale-answer fence captured when a `/me` session check starts. */
interface SessionCheckFence {
  /** True while this check is still the latest and the tab has not signed out or disposed. */
  readonly isCurrent: () => boolean
}

function isSignedOutAnswer(error: unknown): boolean {
  return isAppError(error) && error.status === 401
}

/**
 * In-memory state machine for the API session (ADR-018): holds `AuthState`, the sticky
 * confirmed person ID (D13), expiry timer, activity throttle (D10), and all stale-answer
 * fences (`latestCheck`, `generation`, `provenEnded`, disposal; D14).
 */
export interface ApiSessionStore {
  readonly getSnapshot: () => AuthState
  readonly subscribe: (listener: () => void) => () => void
  readonly personId: () => string | null
  readonly heldProvider: () => IdentityProvider | undefined
  readonly isDisposed: () => boolean
  readonly startCall: () => SessionCallFence
  readonly startSessionCheck: () => SessionCheckFence
  readonly expireIfDue: () => void
  readonly endedByApi: () => void
  readonly personMismatch: () => void
  readonly applySessionCheck: (
    check: SessionCheckFence,
    session: ApiSession,
  ) => void
  readonly applySessionCheckFailure: (
    check: SessionCheckFence,
    error: unknown,
  ) => void
  readonly applySessionExtension: (
    call: SessionCallFence,
    fallbackSession: ApiSession,
    expiry: SessionExpiryBounds,
  ) => void
  readonly applySessionExtensionFailure: (
    call: SessionCallFence,
    error: unknown,
  ) => void
  readonly beginSignIn: () => SessionCallFence
  readonly isConnecting: (call: SessionCallFence) => boolean
  readonly failSignIn: (call: SessionCallFence) => void
  readonly completeSignOut: (call: SessionCallFence) => void
  readonly applySignOutFailure: (
    call: SessionCallFence,
    error: unknown,
    scope: SignOutScope,
  ) => void
  readonly noteActivity: () => void
  readonly dispose: () => void
}

export function createApiSessionStore(onSignOut?: () => void): ApiSessionStore {
  const store = createExternalStore<AuthState>({ status: "initializing" })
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
  let disposed = false

  const state = store.getSnapshot

  function startCall(): SessionCallFence {
    const startedGeneration = generation
    const startedProvenEnded = provenEnded
    const isCurrent = () => !disposed && startedGeneration === generation
    return {
      isCurrent,
      isUnprovenSince: () => isCurrent() && startedProvenEnded === provenEnded,
    }
  }

  function startSessionCheck(): SessionCheckFence {
    const check = (latestCheck += 1)
    const startedGeneration = generation
    return {
      isCurrent: () =>
        !disposed && check === latestCheck && startedGeneration === generation,
    }
  }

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
  function expired(lastError?: SessionFailureCode) {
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

  /** Keeps a connected or expired session on screen, noting the failure. */
  function noteSessionError(lastError: SessionFailureCode): boolean {
    const { status } = state()
    if (status === "connected") {
      keepSession(lastError)
      return true
    }
    if (status === "expired") {
      // Kept, with what it holds on screen: the failure said nothing about the session.
      setState(expired(lastError))
      return true
    }
    return false
  }

  /**
   * Nobody is signed in (401): a session ends, an abandoned sign-in returns where it
   * began, and a tab already signed out stays as it is.
   */
  function applySignedOutRefresh(): void {
    const { status } = state()
    if (status === "connected" || status === "expired") {
      endedByApi()
    } else if (status === "connecting") {
      setState(signInFrom === "expired" ? expired() : { status: "ready" })
    } else if (status !== "ready") {
      setState({ status: "ready" })
    }
  }

  function applySessionCheck(
    check: SessionCheckFence,
    session: ApiSession,
  ): void {
    if (!check.isCurrent()) return
    if (confirmedPersonId !== null && session.personId !== confirmedPersonId) {
      personMismatch()
      return
    }
    lastSlideAt = Date.now()
    publishSession(session)
  }

  function applySessionCheckFailure(
    check: SessionCheckFence,
    error: unknown,
  ): void {
    if (!check.isCurrent()) return
    if (isSignedOutAnswer(error)) {
      applySignedOutRefresh()
      return
    }
    if (!noteSessionError("session-check-failed")) {
      setState({ status: "error", error: "session-check-failed" })
    }
  }

  function applySessionExtension(
    call: SessionCallFence,
    fallbackSession: ApiSession,
    expiry: SessionExpiryBounds,
  ): void {
    // The API extended it: that holds even if the local timer, which is only advisory,
    // expired it meanwhile (D14), but not over a sign-out, a mismatch or a 401 since.
    if (!call.isUnprovenSince()) return
    const current = state()
    if (current.status !== "connected" && current.status !== "expired") return
    lastSlideAt = Date.now()
    publishSession({
      ...(apiSessionOf(current) ?? fallbackSession),
      idleExpiresAt: expiry.idleExpiresAt,
      absoluteExpiresAt: expiry.absoluteExpiresAt,
    })
  }

  function applySessionExtensionFailure(
    call: SessionCallFence,
    error: unknown,
  ): void {
    // A person mismatch has already signed the tab out.
    if (!call.isCurrent() || state().status !== "connected") return
    if (isSignedOutAnswer(error)) endedByApi()
    else keepSession("session-check-failed")
  }

  function beginSignIn(): SessionCallFence {
    // A session check sent before now must not answer over the sign-in.
    latestCheck += 1
    signInFrom = state().status === "expired" ? "expired" : "ready"
    setState({ status: "connecting" })
    return startCall()
  }

  function isConnecting(call: SessionCallFence): boolean {
    return call.isCurrent() && state().status === "connecting"
  }

  function failSignIn(call: SessionCallFence): void {
    if (isConnecting(call)) {
      setState({ status: "error", error: "sign-in-failed" })
    }
  }

  function completeSignOut(call: SessionCallFence): void {
    if (call.isCurrent()) signedOut()
  }

  function applySignOutFailure(
    call: SessionCallFence,
    error: unknown,
    scope: SignOutScope,
  ): void {
    // A person mismatch has already signed the tab out.
    if (!call.isCurrent()) return
    if (isSignedOutAnswer(error)) {
      signedOut(scope === "everywhere" ? "sign-out-all-incomplete" : undefined)
      return
    }
    // The cookie may still be live: never pretend the session ended (D9).
    noteSessionError("sign-out-failed")
  }

  function noteActivity(): void {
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
  }

  function dispose(): void {
    disposed = true
    generation += 1
    clearTimeout(expiryTimer)
  }

  return {
    getSnapshot: state,
    subscribe: store.subscribe,
    personId: () => confirmedPersonId,
    heldProvider: () => heldSession?.provider,
    isDisposed: () => disposed,
    startCall,
    startSessionCheck,
    expireIfDue,
    endedByApi,
    personMismatch,
    applySessionCheck,
    applySessionCheckFailure,
    applySessionExtension,
    applySessionExtensionFailure,
    beginSignIn,
    isConnecting,
    failSignIn,
    completeSignOut,
    applySignOutFailure,
    noteActivity,
    dispose,
  }
}
