import {
  getReconnectDialogContext,
  type AskToReconnect,
} from "./reconnect-dialog-context.svelte.ts"

/** Reads the reconnect dialog opener from context; throws outside `provideReconnectDialog()`. */
export function useReconnectDialog(): AskToReconnect {
  const ask = getReconnectDialogContext()
  if (!ask) {
    throw new Error(
      "useReconnectDialog must be used within AppProviders (after provideReconnectDialog)",
    )
  }
  return ask
}
