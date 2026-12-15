<script lang="ts">
  import { AlertDialog } from "@/components/ui/alert-dialog"
  import { apiSessionOf, type AuthState } from "@/domain/auth/auth-client"

  import { useRequestDisconnect } from "../disconnect-request.svelte.ts"
  import { useAuth } from "../use-auth.svelte.ts"
  import {
    useSessionWarning,
    type WarningKind,
  } from "../use-session-warning.svelte.ts"
  import SessionWarningContent from "./session-warning-content.svelte"

  function warningKind(state: AuthState): WarningKind {
    const session = apiSessionOf(state)
    if (!session) return "sheets"
    return state.status === "connected" &&
      state.expiresAt >= session.absoluteExpiresAt
      ? "limit"
      : "idle"
  }

  /**
   * DHCW's timeout warning, two minutes before the session ends: a countdown, "Stay
   * connected" (a renewal, inside the click, so Google's popup is allowed) and
   * "Disconnect"; in API mode "Stay signed in" (an extension) and "Sign out", or, at the
   * 10-hour limit, "Sign in again" in a new tab, which closes the warning once this tab
   * finds the later limit (D18). Escape or Close leave the session to run out. Focus
   * returns to where it was when the warning closes. Sits above the router, so uses no
   * router hooks or `<Link>`.
   */
  const warning = useSessionWarning()
  const auth = useAuth()
  const disconnect = useRequestDisconnect()
  const kind = $derived(warningKind(auth.state))

  function handleStay(): void {
    // Synchronous inside the click, or the browser blocks the popup (ADR-003).
    auth.connect()
    warning.close()
  }

  function handleDisconnect(): void {
    // Closed first: Disconnect may ask a question in a dialog of its own.
    warning.close()
    disconnect()
  }
</script>

<AlertDialog
  open={warning.open}
  onOpenChange={(next: boolean) => {
    if (!next) warning.close()
  }}
>
  {#if warning.open}
    <SessionWarningContent
      {kind}
      secondsLeft={warning.secondsLeft}
      onStay={handleStay}
      onDisconnect={handleDisconnect}
    />
  {/if}
</AlertDialog>
