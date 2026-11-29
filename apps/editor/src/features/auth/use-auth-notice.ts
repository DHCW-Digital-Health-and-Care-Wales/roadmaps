import { useLocation } from "@tanstack/react-router"
import { useCallback, useState } from "react"

import type {
  AuthErrorCode,
  AuthMode,
  AuthState,
} from "@/domain/auth/auth-client"

import { type ConnectFailure, connectFailure } from "./connect-failure"
import { useAuth } from "./use-auth"

/** What the page notice says about the session, as codes; the notice picks the copy. */
export type AuthNotice =
  /** Connecting failed (nothing loads until it works), or was abandoned. */
  | ConnectFailure
  /** "Stay connected" didn't work. The session carries on until it ends. */
  | { readonly kind: "renewal-failed"; readonly code: AuthErrorCode }
  /** API mode: signing out didn't reach the API, so the session may still be live (D9). */
  | { readonly kind: "sign-out-failed"; readonly code: "sign-out-failed" }
  /** API mode: someone else signed in in this browser, so this tab signed out (D8). */
  | { readonly kind: "person-mismatch"; readonly code: "person-mismatch" }
  /**
   * The user's own disconnect (Sheets) or sign-out (API) worked. Connecting needs none:
   * the page itself shows it.
   */
  | { readonly kind: "confirmed"; readonly code: "disconnected" | "signed-out" }

type Confirmation = Extract<AuthNotice, { kind: "confirmed" }>["code"]

/** A failure the state still carries: it lasts until the next attempt or expiry. */
function failureIn(state: AuthState): AuthNotice | null {
  if (
    (state.status === "connected" || state.status === "expired") &&
    state.lastError === "sign-out-failed"
  ) {
    return { kind: "sign-out-failed", code: "sign-out-failed" }
  }
  if (state.status === "ready" && state.lastError === "person-mismatch") {
    return { kind: "person-mismatch", code: "person-mismatch" }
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

/**
 * The notice for the top of the page in view, and how to dismiss it. A failure lasts as
 * long as the state that carries it; a confirmation at most until the next change of state
 * or page (`AuthNotice` also clears it after a dwell, `useNoticeDwell`). Dismissing hides
 * it until the state changes again.
 */
export function useAuthNotice(): {
  readonly notice: AuthNotice | null
  /**
   * Changes with every new state, so a notice can remount and be announced again when
   * the same failure repeats: Google may report a blocked popup inside the click, before
   * `connecting` is ever rendered.
   */
  readonly version: number
  readonly dismiss: () => void
} {
  const { mode, state } = useAuth()
  const pathname = useLocation({ select: (location) => location.pathname })
  const [seen, setSeen] = useState(state)
  const [seenPathname, setSeenPathname] = useState(pathname)
  const [version, setVersion] = useState(0)
  const [confirmation, setConfirmation] = useState<{
    readonly state: AuthState
    readonly code: Confirmation
  } | null>(null)
  const [dismissed, setDismissed] = useState<AuthState | null>(null)

  // Derived from the previous render (React's "storing information from previous
  // renders" pattern), so each transition and each page change is seen once, with no
  // effect.
  if (seen !== state) {
    setSeen(state)
    setVersion(version + 1)
    const code = confirmationOf(seen, state, mode)
    setConfirmation(code ? { state, code } : null)
  }
  if (seenPathname !== pathname) {
    // Moving on to another page ends a confirmation for good, even on the way back.
    setSeenPathname(pathname)
    setConfirmation(null)
  }

  const confirmed =
    confirmation?.state === state
      ? ({ kind: "confirmed", code: confirmation.code } as const)
      : null
  const notice = dismissed === state ? null : (failureIn(state) ?? confirmed)
  // Stable for a state, so a confirmation's dwell (which depends on it) does not restart
  // when something else re-renders the notice.
  const dismiss = useCallback(() => {
    setDismissed(state)
  }, [state])
  return { notice, version, dismiss }
}
