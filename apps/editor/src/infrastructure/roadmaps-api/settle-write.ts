import type { ErrorCode } from "@roadmaps/api-types"

import { ApiError } from "./api-error"
import { sendReplayingOnce } from "./send-replaying-once"

/**
 * Sends a write through `sendReplayingOnce` and reads it as an outcome: its answer, none
 * confirmed, or a refusal `refusals` names. Any other failure rejects as it is.
 */
export async function settleWrite<T, Refusal extends string>(
  send: (idempotencyKey: string) => Promise<T>,
  refusals: Partial<Record<ErrorCode, Refusal>>,
): Promise<
  { status: "answered"; answer: T } | { status: "unconfirmed" | Refusal }
> {
  try {
    const result = await sendReplayingOnce(send)
    return result.answered
      ? { status: "answered", answer: result.answer }
      : { status: "unconfirmed" }
  } catch (error) {
    const refusal =
      error instanceof ApiError && error.code !== undefined
        ? refusals[error.code]
        : undefined
    if (refusal === undefined) throw error
    return { status: refusal }
  }
}
