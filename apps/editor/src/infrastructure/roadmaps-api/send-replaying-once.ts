import { isAppError } from "@/lib/errors"

import { ApiError } from "./api-error"

/**
 * What a write sent under one idempotency key came to: its answer, a refusal, or none
 * confirmed (STY-149 S2, D5; STY-227 S2). `replayed` tells callers whether an answer or
 * refusal came from the first send (`false`) or the lost-answer replay (`true`).
 */
export type ReplayedWrite<T> =
  | {
      readonly status: "answered"
      readonly answer: T
      readonly replayed: boolean
    }
  /** Neither send was answered readably, or the replay failed on the server: it may have landed. */
  | { readonly status: "unconfirmed" }
  /** Refused by the server (or 5xx on the first send), with whether it came from the replay. */
  | {
      readonly status: "refused"
      readonly error: unknown
      readonly replayed: boolean
    }

/**
 * A write whose answer never arrived, or arrived as a success that can't be read (cut
 * short, or outside the contract): it may have been applied. An `ApiError` is a refusal,
 * so one of the same kind (a newer API's unknown 409) was answered.
 */
function unanswered(error: unknown): boolean {
  if (!isAppError(error) || error instanceof ApiError) return false
  return error.kind === "network" || error.kind === "invalid-response"
}

/** A failure on the server's side (5xx), which may have come after the write applied. */
function failedOnServer(error: unknown): boolean {
  return isAppError(error) && error.status !== undefined && error.status >= 500
}

/**
 * Sends a write under an idempotency key new to it and, when its answer is lost or can't
 * be read, sends it once more under the same key (STY-149 S2, D5; STY-227 S2; CHO-143
 * S1): the API applies a key once and answers its replay with what the first send made
 * (the roadmap as it now is, or an invitation without its one-time link), rights checked
 * again (ADR-017, STY-128, STY-148), so the replay settles what the first send did. Its
 * answer lost or unreadable too, or a server failure (5xx) answering it, leaves the write
 * `unconfirmed`; any other failure returns `{ status: "refused", error, replayed }` so
 * callers can tell a first-attempt refusal apart from a replay refusal (STY-187 D11) and
 * tell a fresh answer apart from a replay answer (STY-187 D9). `send` takes the key and
 * never a signal: once sent, a write waits for its answer. It reads the answer too, so
 * one the domain can't hold is replayed as any unreadable answer is. Call it through
 * `settleWrite`.
 */
export async function sendReplayingOnce<T>(
  send: (idempotencyKey: string) => Promise<T>,
): Promise<ReplayedWrite<T>> {
  const idempotencyKey = crypto.randomUUID()
  try {
    return {
      status: "answered",
      answer: await send(idempotencyKey),
      replayed: false,
    }
  } catch (error) {
    if (!unanswered(error)) return { status: "refused", error, replayed: false }
  }
  try {
    return {
      status: "answered",
      answer: await send(idempotencyKey),
      replayed: true,
    }
  } catch (error) {
    if (unanswered(error) || failedOnServer(error)) {
      return { status: "unconfirmed" }
    }
    return { status: "refused", error, replayed: true }
  }
}
