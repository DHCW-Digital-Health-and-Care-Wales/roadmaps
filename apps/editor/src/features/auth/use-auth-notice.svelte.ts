import { getContext, setContext, untrack } from "svelte"

import { page } from "$app/state"
import type {
  AuthErrorCode,
  AuthMode,
  AuthState,
} from "@/domain/auth/auth-client"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { HeldStateSnapshot } from "@/features/roadmaps/editing/held-state"
import {
  useHeldState,
  useHeldStateSnapshot,
} from "@/features/roadmaps/editing/held-state-context.svelte.ts"
import { parseHashRouteUrl } from "@/lib/hash-route-url"

import { type ConnectFailure, connectFailure } from "./connect-failure"
import { useAuth } from "./use-auth.svelte.ts"

/** What the page notice says about the session, as codes; the notice picks the copy. */
export type AuthNotice =
  /** Connecting failed (nothing loads until it works), or was abandoned. */
  | ConnectFailure
  /** "Stay connected" didn't work. The session carries on until it ends. */
  | { readonly kind: "renewal-failed"; readonly code: AuthErrorCode }
  /** API mode: signing out didn't reach the API, so the session may still be live (D9). */
  | { readonly kind: "sign-out-failed"; readonly code: "sign-out-failed" }
  /**
   * API mode: sign out everywhere found this tab's session already ended, so the other
   * sessions are still live (STY-109 S3).
   */
  | {
      readonly kind: "sign-out-all-incomplete"
      readonly code: "sign-out-all-incomplete"
    }
  /**
   * API mode: someone else signed in in this browser, so this tab signed out (D8),
   * letting go of any unpublished changes (STY-109 D17).
   */
  | {
      readonly kind: "person-mismatch"
      readonly code: "person-mismatch"
      readonly changesDiscarded: boolean
    }
  /**
   * API mode: the tab's organisation is no longer one of the person's, so the tab left it,
   * letting go of any unpublished changes (STY-109 D14, D17).
   */
  | {
      readonly kind: "tenant-removed"
      readonly code: "tenant-removed"
      readonly changesDiscarded: boolean
    }
  /**
   * The user's own disconnect (Sheets) or sign-out (API) worked. Connecting needs none:
   * the page itself shows it.
   */
  | { readonly kind: "confirmed"; readonly code: "disconnected" | "signed-out" }
  /**
   * API mode: the person removed themselves from the tab's organisation, so the tab left
   * it, letting go of any unpublished changes there (STY-113 D14).
   */
  | {
      readonly kind: "confirmed"
      readonly code: "left"
      readonly organisation: LocalisedText
      readonly changesDiscarded: boolean
    }

type Confirmation = "disconnected" | "signed-out"

/**
 * A failure the state still carries: it lasts until the next attempt or expiry. `held`
 * says whether letting go of the session took unpublished changes with it.
 */
function failureIn(
  state: AuthState,
  held: HeldStateSnapshot,
): AuthNotice | null {
  if (
    (state.status === "connected" || state.status === "expired") &&
    state.lastError === "sign-out-failed"
  ) {
    return { kind: "sign-out-failed", code: "sign-out-failed" }
  }
  if (
    state.status === "ready" &&
    state.lastError === "sign-out-all-incomplete"
  ) {
    return { kind: "sign-out-all-incomplete", code: "sign-out-all-incomplete" }
  }
  if (state.status === "ready" && state.lastError === "person-mismatch") {
    return {
      kind: "person-mismatch",
      code: "person-mismatch",
      changesDiscarded:
        held.notice?.reason === "person-mismatch" &&
        held.notice.changesDiscarded,
    }
  }
  if (
    state.status === "expired" &&
    state.lastError === "session-check-failed"
  ) {
    return { kind: "failed", code: "session-check-failed" }
  }
  if (state.status === "connected") {
    return state.lastError
      ? { kind: "renewal-failed", code: state.lastError }
      : null
  }
  return connectFailure(state)
}

/**
 * The user ending a session, by mode: leaving one of `from` for `ready` with no
 * `lastError`, which nothing else does. Sheets' disconnect also cancels a popup still
 * `connecting`; in API mode, `connecting` to `ready` is a sign-in abandoned on the
 * provider's page.
 */
const endings: Record<
  AuthMode,
  { readonly from: readonly AuthState["status"][]; readonly code: Confirmation }
> = {
  sheets: {
    from: ["connecting", "connected", "expired"],
    code: "disconnected",
  },
  api: { from: ["connected", "expired"], code: "signed-out" },
}

/**
 * The confirmation a transition deserves: the user ended a session. Connecting, a
 * renewal (`connected` to `connected`) and an expiry confirm nothing (STY-056 D3).
 */
function confirmationOf(
  before: AuthState,
  after: AuthState,
  mode: AuthMode,
): Confirmation | null {
  const { from, code } = endings[mode]
  return after.status === "ready" &&
    !after.lastError &&
    from.includes(before.status)
    ? code
    : null
}

/** What the tab says of a tenant it let go of: removed, or left by the person. */
function heldNoticeOf({ notice }: HeldStateSnapshot): AuthNotice | null {
  switch (notice?.reason) {
    case "tenant-removed":
      return {
        kind: "tenant-removed",
        code: "tenant-removed",
        changesDiscarded: notice.changesDiscarded,
      }
    case "tenant-left":
      return {
        kind: "confirmed",
        code: "left",
        organisation: notice.organisation,
        changesDiscarded: notice.changesDiscarded,
      }
    default:
      return null
  }
}

/** The page notice, and how to dismiss it. */
export interface AuthNoticeValue {
  readonly notice: AuthNotice | null
  /**
   * Changes with every new state, so a notice can remount and be announced again when
   * the same failure repeats: Google may report a blocked popup inside the click, before
   * `connecting` is ever rendered.
   */
  readonly version: number
  readonly dismiss: () => void
}

const AUTH_NOTICE_KEY = Symbol("AuthNoticeContext")

/**
 * Provides the page notice once from the root layout, above both shells, so a notice
 * outlives the move from one to the other, as a sign-out's does (STY-109 D17). Read
 * through `useAuthNoticeValue`.
 */
export function setAuthNoticeContext(value: AuthNoticeValue): AuthNoticeValue {
  return setContext(AUTH_NOTICE_KEY, value)
}

/** The notice the root layout provides, for `AuthNotice`. */
export function useAuthNoticeValue(): AuthNoticeValue {
  const value = getContext<AuthNoticeValue | undefined>(AUTH_NOTICE_KEY)
  if (!value) {
    throw new Error("useAuthNoticeValue must be used within AuthNoticeContext")
  }
  return value
}

/**
 * The notice for the top of the page in view, and how to dismiss it. A failure lasts as
 * long as the state that carries it; a confirmation at most until the next change of state
 * or the page after the one it moved to (`AuthNotice` also clears it after a dwell,
 * `useNoticeDwell`): a sign-out moves the tab to sign-in, and still says so there (STY-109
 * D17). An API tab's discard of its organisation lasts until dismissed or the next notice;
 * when the person left it themselves, it is a confirmation, with the dwell (STY-113 D14).
 * Dismissing hides a notice until the state changes again. Call it once, from the root
 * layout, which provides it (`setAuthNoticeContext`): a second call would keep its own
 * dismissals. Read it elsewhere with `useAuthNoticeValue`.
 */
export function useAuthNotice(): AuthNoticeValue {
  const auth = useAuth()
  const heldState = useHeldState()
  const held = useHeldStateSnapshot()

  let seen = untrack(() => auth.state)
  let seenPathname = untrack(() => parseHashRouteUrl(page.url).pathname)
  let seenHeldNotice = untrack(() => held.current.notice)
  let version = $state(0)
  let confirmation = $state.raw<{
    readonly state: AuthState
    readonly code: Confirmation
    /** Whether it has already been carried to the page the tab moved to. */
    readonly moved: boolean
  } | null>(null)
  let dismissed = $state.raw<AuthState | null>(null)

  $effect.pre(() => {
    const state = auth.state
    const heldNotice = held.current.notice
    const pathname = parseHashRouteUrl(page.url).pathname
    let nextConfirmation = untrack(() => confirmation)

    if (seen !== state) {
      const previous = seen
      seen = state
      version += 1
      const code = confirmationOf(previous, state, auth.mode)
      nextConfirmation = code ? { state, code, moved: false } : null
      confirmation = nextConfirmation
    }
    if (seenHeldNotice !== heldNotice) {
      seenHeldNotice = heldNotice
      version += 1
    }
    if (seenPathname !== pathname) {
      // Moving on to another page ends a confirmation for good, even on the way back,
      // except, in API mode, the one move its own state causes: a sign-out's to sign-in.
      seenPathname = pathname
      confirmation =
        auth.mode === "api" &&
        nextConfirmation?.state === state &&
        !nextConfirmation.moved
          ? { ...nextConfirmation, moved: true }
          : null
    }
  })

  const notice = $derived.by(() => {
    const state = auth.state
    const heldSnapshot = held.current
    const confirmed =
      confirmation?.state === state
        ? ({ kind: "confirmed", code: confirmation.code } as const)
        : null
    const left = heldNoticeOf(heldSnapshot)
    return dismissed === state
      ? left
      : (failureIn(state, heldSnapshot) ?? left ?? confirmed)
  })

  // Stable reference across re-renders, so a confirmation's dwell does not restart when
  // something else updates the notice (e.g. switching language).
  function dismiss(): void {
    if (heldState.getSnapshot().notice) heldState.dismissNotice()
    dismissed = auth.state
  }

  return {
    get notice() {
      return notice
    },
    get version() {
      return version
    },
    dismiss,
  }
}
