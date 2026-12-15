<script lang="ts" module>
  export interface ConnectButtonProps {
    class?: string | undefined
  }
</script>

<script lang="ts">
  import { LoaderCircle } from "@lucide/svelte"

  import { Button } from "@/components/ui/button"
  import { useTranslation } from "@/i18n"

  import { useAuth } from "../use-auth.svelte.ts"
  import { useConnectAction } from "../use-connect-action.svelte.ts"
  import SignInAgainLink from "./sign-in-again-link.svelte"

  const { class: className }: ConnectButtonProps = $props()

  const auth = useAuth()
  const action = useConnectAction()
  const translation = useTranslation()
</script>

{#if auth.mode === "api"}
  <!-- API mode signs in again in a new tab, keeping this one as it is (STY-109 D12). -->
  <SignInAgainLink class={className} />
{:else}
  <!-- Synchronous inside the click, or the browser blocks the sign-in popup (ADR-003). -->
  <Button
    class={className}
    disabled={action.busy}
    focusableWhenDisabled
    aria-busy={action.busy}
    onclick={action.connect}
  >
    {#if action.busy}
      <LoaderCircle
        data-icon="inline-start"
        aria-hidden="true"
        class="animate-spin"
      />
    {/if}
    {translation.t(action.labelKey)}
  </Button>
{/if}
