import { useQueryClient } from "@tanstack/svelte-query"

import { useRoadmapKeys, useRoadmapScope } from "../roadmap-scope.svelte.ts"
import { readBackAfterWrite } from "./read-back"
import {
  useWriteHoldController,
  type ScopeWriteHoldRequest,
} from "./write-hold-context.svelte.ts"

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

/** Reads back a write and holds the app under the scope captured when the write began. */
export type ReadBackOrHold = (
  write: WriteToHold,
  answer: WriteAnswer,
) => Promise<void>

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
 * Returns a binder that captures the tab's scope (tenant slug and roadmap query keys)
 * synchronously at write start. The bound function reads again what the write can have
 * changed once it has answered, whatever the answer, then holds the app as
 * `holdAfterWrite` says under that starting tenant, even if the tab has moved to another
 * tenant since (STY-129 S3, STY-134 S3). A lost answer holds at once, unread, as the
 * hold's Refresh reads it.
 */
export function useBindReadBackOrHold(): () => ReadBackOrHold {
  const queryClient = useQueryClient()
  const scope = useRoadmapScope()
  const keys = useRoadmapKeys()
  const store = useWriteHoldController()
  return () => {
    const tenantSlug = scope.current
    const boundKeys = keys.current
    const hold = (request: ScopeWriteHoldRequest) =>
      store.hold({ ...request, tenantSlug })
    return async (write, answer) => {
      const readBack =
        answer !== "lost" &&
        (await readBackAfterWrite(queryClient, boundKeys, write.reads))
      void holdAfterWrite(hold, write, answer, readBack)
    }
  }
}
