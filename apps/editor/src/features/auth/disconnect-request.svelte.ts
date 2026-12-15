import { getContext, setContext } from "svelte"

import { useAuth } from "./use-auth.svelte.ts"

/** The question Disconnect asks while changes are pending, and what answers it. */
export interface DisconnectQuestionState {
  readonly open: boolean
  readonly onKeep: () => void
  readonly onDiscard: () => void
  readonly onCancel: () => void
}

const DISCONNECT_REQUEST_KEY = Symbol("DisconnectRequestContext")
const DISCONNECT_QUESTION_KEY = Symbol("DisconnectQuestionContext")

/**
 * Provides what a Disconnect button calls when something below the auth provider must be
 * asked first (pending edits, ADR-012): it may disconnect at once, ask, or not disconnect.
 * Without one, `useRequestDisconnect()` disconnects directly.
 */
export function setDisconnectRequest(request: () => void): () => void {
  return setContext(DISCONNECT_REQUEST_KEY, request)
}

/** The Disconnect action every Disconnect button calls. */
export function useRequestDisconnect(): () => void {
  const request = getContext<(() => void) | undefined>(DISCONNECT_REQUEST_KEY)
  const { disconnect } = useAuth()
  return request ?? disconnect
}

/**
 * Provides the Disconnect question's reactive state from `PendingChangesProvider` (which
 * sits above the router) for `DisconnectQuestion` inside the router, so its links reach
 * the router.
 */
export function setDisconnectQuestion(
  question: DisconnectQuestionState,
): DisconnectQuestionState {
  return setContext(DISCONNECT_QUESTION_KEY, question)
}

/** The Disconnect question's reactive state, for `DisconnectQuestion`. */
export function useDisconnectQuestion(): DisconnectQuestionState {
  const question = getContext<DisconnectQuestionState | undefined>(
    DISCONNECT_QUESTION_KEY,
  )
  if (!question) {
    throw new Error(
      "useDisconnectQuestion must be used within a PendingChangesProvider",
    )
  }
  return question
}
