import { getContext, setContext } from "svelte"

import { useAuth } from "./use-auth.svelte.ts"

/** An action that waits for the Product Lead to reconnect. */
export interface ReconnectRequest {
  /** The control that was pressed: focus returns to it as the dialog closes. */
  readonly from: HTMLElement | null
  /** Carries on with the action, once reconnected. */
  readonly carryOn: () => void
}

/** Opens the reconnect dialog for a request. Provided by `provideReconnectDialog()`. */
export type AskToReconnect = (request: ReconnectRequest) => void

/** State and controls for the reconnect dialog overlay (`ReconnectDialogHost`). */
export interface ReconnectDialogController {
  readonly request: ReconnectRequest | null
  readonly dismiss: () => void
}

const RECONNECT_REQUEST_KEY = Symbol("ReconnectRequestContext")

/** Provides the reconnect dialog opener directly (used by `provideReconnectDialog` and tests). */
export function setReconnectDialogContext(ask: AskToReconnect): AskToReconnect {
  return setContext(RECONNECT_REQUEST_KEY, ask)
}

/** Reads the reconnect dialog opener from context, or `undefined` outside a provider. */
export function getReconnectDialogContext(): AskToReconnect | undefined {
  return getContext<AskToReconnect | undefined>(RECONNECT_REQUEST_KEY)
}

/**
 * Provides the reconnect dialog context and manages the pending action lifecycle
 * (`useSessionAction`, STY-057): once reconnected, carries on after the dialog closes and
 * focus has returned to the control; an API sign-out drops any waiting request
 * (STY-109 D10). Pair with `<ReconnectDialogHost {reconnect} />` above the router.
 */
export function provideReconnectDialog(): ReconnectDialogController {
  const auth = useAuth()
  let request = $state.raw<ReconnectRequest | null>(null)
  // The request just reconnected for: it carries on once its dialog has gone and focus
  // has returned to the control, so whatever it opens takes focus from there.
  let reconnected = $state.raw<ReconnectRequest | null>(null)

  setReconnectDialogContext((next) => {
    request = next
  })

  $effect.pre(() => {
    const current = request
    if (!current) return
    // An API tab signed out, or signed out by another person's sign-in, drops what waited
    // on its session (STY-109 D10).
    if (auth.mode === "api" && auth.state.status === "ready") {
      request = null
      return
    }
    if (auth.state.status === "connected") {
      request = null
      reconnected = current
    }
  })

  $effect(() => {
    const pending = reconnected
    if (!pending) return
    reconnected = null
    pending.carryOn()
  })

  return {
    get request() {
      return request
    },
    dismiss() {
      request = null
    },
  }
}
