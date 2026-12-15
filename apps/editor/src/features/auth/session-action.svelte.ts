import { onDestroy } from "svelte"

import { getReconnectDialogContext } from "./reconnect-dialog-context.svelte.ts"
import { useAuth } from "./use-auth.svelte.ts"

/**
 * Wraps an action that needs a session, such as a write or a read (STY-057): while
 * connected it runs at once; otherwise the reconnect dialog asks to reconnect first and,
 * once reconnected, the action carries on, reading the component's current state/props.
 * Call the result with the control pressed (`event.currentTarget`, or a form's
 * `event.submitter`), where focus returns. An action whose component has unmounted by
 * then does not carry on. Wrap every such handler, wherever its control sits (a pinned
 * bar, a menu, the navigation), and never disable the control while the session has ended:
 * the reconnect dialog is how it asks.
 */
export function useSessionAction(
  action: () => void,
): (from: HTMLElement | null) => void {
  const askToReconnect = getReconnectDialogContext()
  if (!askToReconnect) {
    throw new Error(
      "useSessionAction must be used within AppProviders (after provideReconnectDialog)",
    )
  }
  const auth = useAuth()
  let alive = true
  onDestroy(() => {
    alive = false
  })

  return (from) => {
    if (auth.state.status === "connected") {
      action()
      return
    }
    askToReconnect({
      from,
      carryOn: () => {
        if (alive) action()
      },
    })
  }
}
