import type { ApiSession, SignInProvider } from "./api-session"
import type {
  InvitationPreview,
  RedeemInvitationRequest,
  RedeemOutcome,
} from "./invitation"

/** Where the editor's data comes from, chosen at build time (`VITE_DATA_SOURCE`). */
export type AuthMode = "sheets" | "api"

/** Why connecting failed. The client moves to the `error` state. */
export type AuthFailureCode =
  | "script-load-failed"
  | "access-denied"
  | "scope-not-granted"
  | "unknown"
  /** API mode: the API couldn't say whether a session is signed in (network, 5xx). */
  | "session-check-failed"
  /** API mode: the API couldn't start a sign-in, or answered with an unusable address. */
  | "sign-in-failed"

/** Why a connection attempt was abandoned. The user can just try again. */
export type AuthCancellationCode = "popup-closed" | "popup-blocked"

/** API mode: why signing out didn't happen, or happened without the user asking. */
type AuthSessionCode =
  /** The API couldn't be reached to sign out, so the session may still be live. */
  | "sign-out-failed"
  /** Someone else signed in in this browser, so this tab treats itself as signed out. */
  | "person-mismatch"
  /**
   * Sign out everywhere found this tab's session already ended, so it ended no other: the
   * tab is signed out, the person's other sessions are not.
   */
  | "sign-out-all-incomplete"

/**
 * Every auth error code. These are codes, never copy: the UI picks localised text for
 * each one (ADR-008).
 */
export type AuthErrorCode =
  AuthFailureCode | AuthCancellationCode | AuthSessionCode

/**
 * Why the latest attempt from `expired` didn't succeed: a reconnect abandoned (Sheets'
 * popup), or, in API mode, a sign-out or a session check that didn't reach an answer.
 */
type ExpiredLastError =
  AuthCancellationCode | "sign-out-failed" | "session-check-failed"

/** A Google Sheets session: it proves access, not identity (ADR-003). */
interface ConnectedState {
  readonly status: "connected"
  /**
   * Epoch ms after which the session is no longer used: shortly before Google's token
   * expiry, or the API session's idle expiry (capped by its absolute expiry).
   */
  readonly expiresAt: number
  /**
   * Why the latest renewal didn't succeed (the session still runs until `expiresAt`), or,
   * in API mode, why the latest sign-out didn't.
   */
  readonly lastError?: AuthErrorCode
}

/** An API session: the signed-in person and their tenants (ADR-018). */
export interface ApiConnectedState extends ConnectedState {
  readonly session: ApiSession
}

/** A session that has ended, or may have: its page stays on screen until a sign-in. */
interface ExpiredState {
  readonly status: "expired"
  readonly lastError?: ExpiredLastError
}

/**
 * An expired API session, still holding the session it was: the tab keeps its person,
 * tenant and open work on screen until the same person signs in again (ADR-018 Option 15).
 */
interface ApiExpiredState extends ExpiredState {
  readonly session: ApiSession
}

/**
 * The session as the UI sees it, in either mode. It never contains an access token: the
 * Sheets adapter keeps Google's to itself, and the API's session is an `HttpOnly` cookie.
 */
export type AuthState =
  | { readonly status: "initializing" }
  | {
      readonly status: "ready"
      readonly lastError?:
        AuthCancellationCode | "person-mismatch" | "sign-out-all-incomplete"
    }
  | { readonly status: "connecting" }
  | ConnectedState
  | ApiConnectedState
  | ExpiredState
  | ApiExpiredState
  | { readonly status: "error"; readonly error: AuthFailureCode }

/** A sign-in choice and its invitation domains, exact for Google and *.example for the mock. */
interface EnabledSignInProvider {
  readonly id: SignInProvider
  readonly allowedEmailDomains: readonly string[]
}

/**
 * The sign-in providers the API has enabled, which it is asked for on start, beside the
 * session check (STY-123). Kept apart from `AuthState`: not knowing them leaves the
 * session as it is. `unavailable` when the API couldn't say, or enabled none.
 */
export type SignInProviders =
  | { readonly status: "loading" }
  | {
      readonly status: "loaded"
      /** In the API's order, never empty. */
      readonly providers: readonly EnabledSignInProvider[]
    }
  | { readonly status: "unavailable" }

/** The API session a state holds: only an API mode `connected` state has one. */
export function apiSessionOf(state: AuthState): ApiSession | null {
  return state.status === "connected" && "session" in state
    ? state.session
    : null
}

/** The startup session check couldn't answer: its Try again card stands for the page. */
export function sessionCheckFailed(state: AuthState): boolean {
  return state.status === "error" && state.error === "session-check-failed"
}

/**
 * Nobody is signed in, as far as the tab can tell: signed out, or a sign-in that failed.
 * A session check that couldn't answer is not this: it may yet find a session.
 */
export function isSignedOut(state: AuthState): boolean {
  return (
    state.status === "ready" ||
    (state.status === "error" && !sessionCheckFailed(state))
  )
}

/**
 * The API session the tab holds on screen: a `connected` one, or the one an `expired`
 * state kept. Its person, tenants and names; only `apiSessionOf` is a live session.
 */
export function heldApiSessionOf(state: AuthState): ApiSession | null {
  return (state.status === "connected" || state.status === "expired") &&
    "session" in state
    ? state.session
    : null
}

/**
 * What both modes' clients offer. Members are standalone functions, so they can be passed
 * around detached (e.g. to `useSyncExternalStore`).
 */
interface AuthClientBase {
  /** The current state. The object only changes identity when the state changes. */
  readonly getSnapshot: () => AuthState
  /** Registers a change listener and returns its unsubscribe function. */
  readonly subscribe: (listener: () => void) => () => void
  /**
   * Starts connecting from `ready`, `expired` or `error`, or renews a `connected`
   * session: a renewal stays `connected` throughout and ends in a new `connected` snapshot,
   * with a later `expiresAt` or a `lastError`. Call it synchronously from a user gesture,
   * or the browser may block Google's popup.
   */
  readonly connect: () => void
  /** Ends the session: Sheets revokes access where possible; API mode signs out. */
  readonly disconnect: () => void
  /** The data source rejected the session (e.g. HTTP 401): `connected` becomes `expired`. */
  readonly reportUnauthenticated: () => void
}

/** The Google Identity Services client (ADR-003). */
export interface SheetsAuthClient extends AuthClientBase {
  readonly mode: "sheets"
}

/**
 * The API's sign-in and session (ADR-018). `connect()` extends a `connected` session, or
 * signs in again with the provider of the session the tab holds while the API still
 * enables it, or else leaves for the sign-in page to choose one (STY-123);
 * `disconnect()` signs out. Each session action settles its outcome on the state and
 * never rejects; the invitation methods leave the state as it is and reject with an
 * `AppError` instead (STY-112 D14, D15).
 */
export interface ApiAuthClient extends AuthClientBase {
  readonly mode: "api"
  /** The sign-in providers the API has enabled (STY-123). */
  readonly getProviders: () => SignInProviders
  /** Registers a listener for `getProviders` and returns its unsubscribe function. */
  readonly subscribeProviders: (listener: () => void) => () => void
  /** Asks the API again which providers it enables. */
  readonly refreshProviders: () => Promise<void>
  /**
   * Starts the sign-in with `provider`, leaving the page for its sign-in. `returnPath`, a
   * relative path the caller has validated, is where the API sends the tab back to once
   * it is signed in; the API's default is `/`.
   */
  readonly signIn: (
    provider: SignInProvider,
    returnPath?: string,
  ) => Promise<void>
  /** Asks the API who is signed in, and moves to what it says. */
  readonly refreshSession: () => Promise<void>
  /** Extends a `connected` session's idle expiry. */
  readonly extendSession: () => Promise<void>
  /**
   * Ends this session. A 401 counts as ended; a person mismatch signs the tab out as any
   * call's does; any other failure keeps the session, with `sign-out-failed`.
   */
  readonly signOut: () => Promise<void>
  /** Ends every session of the person, as `signOut` ends this one. */
  readonly signOutAll: () => Promise<void>
  /**
   * What the invitation `token` offers, before anyone signs in (STY-112 S1). Rejects with
   * an `AppError`: `not-found` for any token but a valid pending invitation's, a malformed
   * one included, which is never sent.
   */
  readonly lookupInvitation: (
    token: string,
    options?: { readonly signal?: AbortSignal | undefined },
  ) => Promise<InvitationPreview>
  /**
   * Accepts an invitation: starts its sign-in and leaves the page for it (STY-112 S2),
   * or says it can't be used. Rejects with an `AppError` when the sign-in couldn't start
   * (the network, the API, or an address the editor may not leave for), so the person
   * can try again, and with the signal's reason once its caller has let the attempt go;
   * the session the tab holds is untouched either way.
   */
  readonly redeemInvitation: (
    request: RedeemInvitationRequest,
  ) => Promise<RedeemOutcome>
}

/** App-level authorisation port, implemented in infrastructure, one per mode. */
export type AuthClient = SheetsAuthClient | ApiAuthClient
