import type { AuthClient } from "@/domain/auth/auth-client"

import { useAuth } from "./use-auth.svelte.ts"

export interface ConnectAction {
  readonly labelKey: "auth.reconnect" | "auth.connect"
  readonly busy: boolean
  readonly connect: AuthClient["connect"]
}

/**
 * What a control that connects Google says and whether it can be pressed, for the
 * session as it is: Reconnect after expiry, otherwise Connect, and busy while sign-in
 * loads or its popup is open. The control calls `connect` synchronously inside its click,
 * or the browser blocks the popup (ADR-003).
 */
export function useConnectAction(): ConnectAction {
  const auth = useAuth()
  return {
    get labelKey() {
      return auth.state.status === "expired" ? "auth.reconnect" : "auth.connect"
    },
    get busy() {
      const { status } = auth.state
      return status === "initializing" || status === "connecting"
    },
    connect: auth.connect,
  }
}
