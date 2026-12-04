import { useQueryClient } from "@tanstack/react-query"

import { useRoadmapKeys } from "../roadmap-scope"
import { readBackAfterWrite } from "./read-back"
import { useWriteHold, type ScopeWriteHoldRequest } from "./write-hold-context"

/**
 * What a write's answer said: it landed; it didn't (refused, failed, or there was
 * nothing to change); or it was lost, so it may or may not have landed.
 */
export type WriteAnswer = "landed" | "not-landed" | "lost"

/**
 * The answer of a write whose outcome is `status` (none once it failed), given the
 * status it has once it landed; a write whose answer was lost is `unconfirmed`.
 */
export function writeAnswer<S extends string>(
  status: S | undefined,
  landed: NoInfer<S>,
): WriteAnswer {
  if (status === landed) return "landed"
  return status === "unconfirmed" ? "lost" : "not-landed"
}

/** The write a hold names, what its Refresh reads, and when it began. */
export type WriteToHold = Pick<
  ScopeWriteHoldRequest,
  "write" | "reads" | "since"
>

/**
 * Holds the app after a write (DEF-015): once its answer was lost, or once it landed and
 * what it can have changed wasn't read back (`readBack` false). Returns the hold, which
 * settles once a Refresh ends it, or `null` when none is needed.
 */
export function holdAfterWrite(
  hold: (request: ScopeWriteHoldRequest) => Promise<void>,
  write: WriteToHold,
  answer: WriteAnswer,
  readBack: boolean,
): Promise<void> | null {
  if (answer === "lost") return hold({ ...write, landed: false })
  if (answer === "landed" && !readBack) return hold({ ...write, landed: true })
  return null
}

/**
 * Reads again what a write can have changed once it has answered, whatever the answer,
 * then holds the app as `holdAfterWrite` says. A lost answer holds at once, unread, as
 * the hold's Refresh reads it.
 */
export function useReadBackOrHold(): (
  write: WriteToHold,
  answer: WriteAnswer,
) => Promise<void> {
  const queryClient = useQueryClient()
  const keys = useRoadmapKeys()
  const hold = useWriteHold()
  return async (write, answer) => {
    const readBack =
      answer !== "lost" &&
      (await readBackAfterWrite(queryClient, keys, write.reads))
    void holdAfterWrite(hold, write, answer, readBack)
  }
}
