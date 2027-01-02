import { readStored, writeStored } from "./tab-storage"

/**
 * The steps of this tab's history that someone signed in had a results page open at, by the
 * router's key, each with whose it was until they sign out. Coming back to one is following
 * no link, so its search is for nobody else (STY-321 S4).
 */
const OPENED_STORAGE_KEY = "roadmaps.search.opened"

/** A step of the browser's history, as the router's guards are given it. */
export interface HistoryStep {
  readonly __TSR_key?: string | undefined
}

/** Who had it open, `null` once they have signed out, or `undefined` if nobody did. */
export function whoOpened({ __TSR_key: key = "" }: HistoryStep): unknown {
  return openedSteps()[key]
}

export function noteOpened(step: HistoryStep, personId: string): void {
  const { __TSR_key: key } = step
  if (key === undefined) return
  writeStored(OPENED_STORAGE_KEY, { ...openedSteps(), [key]: personId })
  // An address typed or pasted over an open page makes a step without a key, which the
  // router reads with another each time: it is given the one noted. The router's own
  // `replaceState`, on `history` itself, would open the page again.
  if (!history.state) {
    History.prototype.replaceState.call(history, step, "")
  }
}

/** The steps stay nobody's, so that nobody else's sign-in opens them. */
export function forgetWhoOpened(): void {
  const keys = Object.keys(openedSteps())
  if (keys.length === 0) return
  writeStored(
    OPENED_STORAGE_KEY,
    Object.fromEntries(keys.map((key) => [key, null])),
  )
}

/** Whose each step is, which anything in the browser may have written. */
function openedSteps(): Record<string, unknown> {
  return { ...(readStored(OPENED_STORAGE_KEY) as object | null) }
}
