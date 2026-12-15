<script lang="ts" module>
  export interface RefreshButtonProps {
    /** A read is in flight: the button is busy and spins. */
    fetching: boolean
    onRefresh: () => void
    class?: string | undefined
  }
</script>

<script lang="ts">
  import { RefreshCw } from "@lucide/svelte"

  import { Button } from "@/components/ui/button"
  import { useSessionAction } from "@/features/auth/session-action.svelte.ts"
  import { useTranslation } from "@/i18n"
  import { cn } from "@/lib/utils"

  /**
   * Reads a page's data again (its roadmaps, or a tenant's members); busy while it reads.
   * After the session has expired it asks to reconnect first, then reads (STY-057). On a
   * phone, below 640px, it is a square icon button, still named "Refresh" (STY-058).
   */
  const { fetching, onRefresh, class: className }: RefreshButtonProps = $props()

  const translation = useTranslation()
  const refresh = useSessionAction(() => {
    onRefresh()
  })
</script>

<Button
  variant="secondary"
  disabled={fetching}
  focusableWhenDisabled
  class={cn(
    // The last class beats the size's padding for an icon at the start.
    "max-sm:w-10 max-sm:gap-0 max-sm:px-0 max-sm:has-data-[icon=inline-start]:px-0",
    className,
  )}
  aria-busy={fetching}
  onclick={(
    event: MouseEvent & { currentTarget: EventTarget & HTMLButtonElement },
  ) => {
    refresh(event.currentTarget)
  }}
>
  <RefreshCw
    data-icon="inline-start"
    aria-hidden="true"
    class={cn(fetching && "animate-spin")}
  />
  <span class="max-sm:sr-only">{translation.t("roadmaps.refresh")}</span>
</Button>
