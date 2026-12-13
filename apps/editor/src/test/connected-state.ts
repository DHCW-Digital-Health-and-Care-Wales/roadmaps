import type { AuthState } from "@/domain/auth/auth-client"

/**
 * A connected session ending an hour from now. A test that fakes the date takes this
 * after faking it: an expiry from the real clock can be weeks away, which overflows the
 * session warning's timer.
 */
export function connectedNow(): AuthState {
  return { status: "connected", expiresAt: Date.now() + 3_600_000 }
}

/**
 * The state of a connected session, for a test that renders a page as connected (test
 * code only). A test that fakes the date uses {@link connectedNow}.
 */
export const connected: AuthState = connectedNow()
