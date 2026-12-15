<script lang="ts" module>
  export interface ProviderButtonProps {
    /** What pressing it does, naming the provider ("Sign in with Google"). */
    label: string
    disabled?: boolean | undefined
    /** Shows the sign-in under way. */
    busy: boolean
    onclick: () => void
  }
</script>

<script lang="ts">
  import { LoaderCircle } from "@lucide/svelte"

  import { Button } from "@/components/ui/button"

  /**
   * A full-width button that starts a sign-in with one provider, on sign-in and on an
   * invitation (STY-112 D13). Its label wraps rather than clipping, so the longest Welsh
   * one fits a 375px screen.
   */
  const {
    label,
    disabled = false,
    busy,
    onclick,
  }: ProviderButtonProps = $props()
</script>

<Button
  class="h-auto min-h-10 w-full py-2 text-center text-balance whitespace-normal"
  {disabled}
  focusableWhenDisabled
  aria-busy={busy}
  {onclick}
>
  {#if busy}
    <LoaderCircle
      data-icon="inline-start"
      aria-hidden="true"
      class="animate-spin"
    />
  {/if}
  {label}
</Button>
