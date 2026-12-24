import type { ErrorCode } from "@roadmaps/api-types"

import type { AccessRefusal } from "@/domain/assignments/roadmap-assignments"
import { isAppError, isUnauthenticated } from "@/lib/errors"

import { ApiError } from "./api-error"
import { sendReplayingOnce } from "./send-replaying-once"

/** What an idempotent write came to, `refusal` being the route's own reading of it. */
type SettledWrite<T, Refusal> =
  | {
      readonly status: "answered"
      readonly answer: T
      /** Answered by the replay, so with what the API holds now. */
      readonly replayed: boolean
    }
  /** Refused by a code that proves nothing was written. */
  | { readonly status: "refused"; readonly refusal: Refusal }
  /** It may have been written. `error` is what its replay was refused with, if it was. */
  | { readonly status: "unconfirmed"; readonly error?: unknown }

/**
 * Codes that settle a first send only: the API can answer a replay with them although the
 * first send landed, as a save deletes the scratch it saved, and an entry, a roadmap or a
 * membership may have gone since.
 */
const FIRST_SEND_ONLY: ReadonlySet<ErrorCode | undefined> = new Set([
  "request.not_found",
  "scratch.version_conflict",
])

/**
 * Settles every write the API keeps under an idempotency key (CHO-143 S1), through
 * `sendReplayingOnce`. `refusalOf` names the refusals the route's callers know, `null` for
 * any other, and throws for one whose params are outside the contract. Name there only
 * codes the API checks after it answers an exact replay: then a replay refused with one
 * proves the first send wrote nothing. A first send refused otherwise rejects as it was;
 * a replay refused otherwise proves nothing, so the write is `unconfirmed`. An ended
 * session always rejects, so the query client hears of it.
 */
export async function settleWrite<T, Refusal>(
  send: (idempotencyKey: string) => Promise<T>,
  refusalOf: (error: ApiError) => Refusal | null,
): Promise<SettledWrite<T, Refusal>> {
  const result = await sendReplayingOnce(send)
  if (result.status !== "refused") return result
  const { error, replayed } = result
  if (isUnauthenticated(error)) throw error
  if (
    error instanceof ApiError &&
    !(replayed && FIRST_SEND_ONLY.has(error.code))
  ) {
    const refusal = refusalOf(error)
    if (refusal !== null) return { status: "refused", refusal }
  }
  if (!replayed) throw error
  return { status: "unconfirmed", error }
}

/** Reads a refusal by its code alone, for `settleWrite`. */
export function refusalByCode<Refusal extends string>(
  refusals: Partial<Record<ErrorCode, Refusal>>,
): (error: ApiError) => Refusal | null {
  return ({ code }) => (code === undefined ? null : (refusals[code] ?? null))
}

/**
 * Whether `error` refused a write for permission or found nothing, coded or not: the
 * person's own role or membership may have changed, so their session is to be checked.
 */
export function accessRefusal(error: unknown): AccessRefusal | undefined {
  if (!isAppError(error)) return undefined
  const { kind } = error
  return kind === "forbidden" || kind === "not-found" ? kind : undefined
}
