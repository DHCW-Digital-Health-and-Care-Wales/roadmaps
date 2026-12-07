import type { HeldState } from "../editing/held-state"

/**
 * Each way a write's session, or its tenant DHCW, is let go of while it is under way, as
 * `HeldState` lets them go (test code only).
 */
export const LET_GO: readonly (readonly [
  string,
  (heldState: HeldState) => void,
])[] = [
  [
    "its tenant is let go of",
    (heldState) => {
      heldState.discard("tenant-removed", "dhcw")
    },
  ],
  [
    "the session ends",
    (heldState) => {
      heldState.discard("sign-out")
    },
  ],
]
