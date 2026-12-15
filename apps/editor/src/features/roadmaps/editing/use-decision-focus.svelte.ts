import type { Conflict } from "@/domain/roadmap/roadmap-changes"

import type { OpenConflict } from "./conflicts"

export interface DecisionFocus {
  /** Registers or clears the Keep mine button of the conflict keyed `key`. */
  readonly keepMineRef: (
    key: string,
  ) => (button: HTMLButtonElement | null) => void
  /** Reads the registered Keep mine button of the conflict keyed `key`. */
  readonly getKeepMine: (key: string) => HTMLButtonElement | null
  /** Call as `conflict` is decided, before the decision is stored. */
  readonly decided: (conflict: Conflict) => void
  /** The Keep mine button of the first conflict still open, where a review starts. */
  readonly firstOpen: () => HTMLButtonElement | null
}

/**
 * Moves focus as the review's conflicts are decided: to the Keep mine of the next one
 * still open, in the decided one's place, then, once none is, to `after()`.
 */
export function useDecisionFocus(
  getOpen: () => readonly OpenConflict[],
  after: () => HTMLElement | null,
): DecisionFocus {
  const keepMineButtons: Record<string, HTMLButtonElement | undefined> = {}
  let decidedAt = $state<number | null>(null)

  // Runs after the DOM update the decision causes, once the conflict has closed.
  $effect(() => {
    const open = getOpen()
    const index = decidedAt
    if (index === null) return
    decidedAt = null
    const next = open[Math.min(index, open.length - 1)]
    const target = next ? keepMineButtons[next.key] : after()
    target?.focus()
  })

  return {
    keepMineRef: (key) => (button) => {
      keepMineButtons[key] = button ?? undefined
    },
    getKeepMine: (key) => keepMineButtons[key] ?? null,
    decided: (conflict) => {
      decidedAt = getOpen().findIndex((each) => each.conflict === conflict)
    },
    firstOpen: () => {
      const [first] = getOpen()
      return (first && keepMineButtons[first.key]) ?? null
    },
  }
}
