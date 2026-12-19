import { useState } from "react"

import { useApiAuth } from "./use-api-auth"

export type SignInAgainCheckResult = "not-yet" | "failed" | null

export interface SignInAgainCheckState {
  readonly opened: boolean
  readonly checking: boolean
  readonly checked: SignInAgainCheckResult
  readonly markOpened: () => void
  readonly checkSignedIn: () => void
}

/**
 * Shared state for API mode's "Sign in again -> I've signed in" check (`STY-109` D11,
 * D18; `STY-218` D7): tracks whether the member opened the sign-in tab, runs
 * `refreshSession()` on demand, and classifies an expired follow-up as `"not-yet"` or
 * `"failed"`.
 */
export function useSignInAgainCheck(): SignInAgainCheckState {
  const { refreshSession, getSnapshot } = useApiAuth()
  const [opened, setOpened] = useState(false)
  const [checking, setChecking] = useState(false)
  const [checked, setChecked] = useState<SignInAgainCheckResult>(null)

  const markOpened = () => {
    setOpened(true)
  }

  const checkSignedIn = () => {
    setChecked(null)
    setChecking(true)
    void refreshSession().then(() => {
      setChecking(false)
      const after = getSnapshot()
      if (after.status === "expired") {
        setChecked(
          after.lastError === "session-check-failed" ? "failed" : "not-yet",
        )
      }
    })
  }

  return { opened, checking, checked, markOpened, checkSignedIn }
}
