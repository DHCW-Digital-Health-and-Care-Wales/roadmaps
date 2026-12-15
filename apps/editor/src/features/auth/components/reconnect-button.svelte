<script lang="ts" module>
  import type { ButtonSize } from "@/components/ui/button/button-variants"

  export interface ReconnectButtonProps {
    /** Sheets mode's button; API mode's link takes none (no caller there needs one). */
    ref?: HTMLButtonElement | null | undefined
    size?: ButtonSize | undefined
    /** Called after reconnecting has started, inside the same click. */
    onReconnect?: (() => void) | undefined
  }
</script>

<script lang="ts">
  import { LoaderCircle } from "@lucide/svelte"

  import { Button } from "@/components/ui/button"
  import { useTranslation } from "@/i18n"

  import { useAuth } from "../use-auth.svelte.ts"
  import SignInAgainLink from "./sign-in-again-link.svelte"

  let {
    ref = $bindable(null),
    size = "default",
    onReconnect,
  }: ReconnectButtonProps = $props()

  const auth = useAuth()
  const translation = useTranslation()
  const busy = $derived(auth.state.status === "connecting")

  function handleReconnect() {
    // Synchronous inside the click, or the browser blocks the sign-in popup (ADR-003).
    auth.connect()
    onReconnect?.()
  }
</script>

{#if auth.mode === "api"}
  <!-- API mode signs in again in a new tab, keeping this one as it is (STY-109 D12). -->
  <SignInAgainLink
    size={size === "sm" ? "sm" : "default"}
    onclick={() => {
      onReconnect?.()
    }}
  />
{:else}
  <Button
    bind:ref
    {size}
    disabled={busy}
    focusableWhenDisabled
    aria-busy={busy}
    onclick={handleReconnect}
  >
    {#if busy}
      <LoaderCircle
        data-icon="inline-start"
        aria-hidden="true"
        class="animate-spin"
      />
    {/if}
    {translation.t("auth.reconnect")}
  </Button>
{/if}
