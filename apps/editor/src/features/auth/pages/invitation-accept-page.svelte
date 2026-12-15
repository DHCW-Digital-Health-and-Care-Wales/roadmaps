<script lang="ts" module>
  import type { InvitationTokenStore } from "../invitation-token"

  export interface InvitationAcceptPageProps {
    /** The token taken from the invitation link, in memory alone (STY-112 D15). */
    tokens: InvitationTokenStore
  }
</script>

<script lang="ts">
  import { onDestroy, untrack } from "svelte"

  import { beforeNavigate } from "$app/navigation"
  import { fromExternalStore } from "@/lib/from-external-store.svelte.ts"
  import { parseHashRouteUrl } from "@/lib/hash-route-url"

  import InvitationCards from "../components/invitation-cards.svelte"
  import HeldInvitation from "./held-invitation.svelte"

  /**
   * An invitation link's page (STY-112 S1–S3): what the invitation offers, with Accept
   * and sign in, or why it can't be used. Opening it redeems nothing (ADR-018 §Getting in).
   * Each link taken starts afresh, so a second pasted over the first is looked up anew.
   * Leaving the page clears the token from memory (ADR-018, STY-112 D15).
   */
  const { tokens }: InvitationAcceptPageProps = $props()

  const snapshot = fromExternalStore(untrack(() => tokens))

  beforeNavigate((navigation) => {
    if (navigation.willUnload) return
    const targetPath = navigation.to?.url
      ? parseHashRouteUrl(navigation.to.url).pathname
      : null
    if (targetPath !== "/invitations/accept") {
      tokens.clear()
    }
  })

  onDestroy(() => {
    untrack(() => tokens).clear()
  })
</script>

{#if snapshot.current.status === "absent"}
  <InvitationCards kind="reopen" />
{:else if snapshot.current.status === "spent"}
  <InvitationCards kind="unavailable" />
{:else}
  {#key snapshot.current.seq}
    <HeldInvitation seq={snapshot.current.seq} {tokens} />
  {/key}
{/if}
