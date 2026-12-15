<script lang="ts">
  import { Tooltip as TooltipPrimitive } from "bits-ui"
  import type { Snippet } from "svelte"

  import { hasTooltipProvider } from "./tooltip-context"

  type TooltipProps = Omit<
    TooltipPrimitive.RootProps,
    | "open"
    | "onOpenChange"
    | "onOpenChangeComplete"
    | "delayDuration"
    | "children"
  > & {
    open?: boolean | undefined
    onOpenChange?: ((open: boolean) => void) | undefined
    onOpenChangeComplete?: ((open: boolean) => void) | undefined
    delayDuration?: number | undefined
    children?: Snippet | undefined
  }

  let {
    open = $bindable<boolean | undefined>(undefined),
    onOpenChange,
    onOpenChangeComplete,
    delayDuration,
    children,
    ...restProps
  }: TooltipProps = $props()

  const insideProvider = hasTooltipProvider()
  let uncontrolledOpen = $state(false)

  function getOpen(): boolean {
    return open ?? uncontrolledOpen
  }

  function setOpen(next: boolean): void {
    if (open === undefined) {
      uncontrolledOpen = next
    } else if (!onOpenChange) {
      open = next
    }
    onOpenChange?.(next)
  }

  function handleOpenChangeComplete(next: boolean) {
    onOpenChangeComplete?.(next)
  }
</script>

{#if insideProvider}
  <TooltipPrimitive.Root
    bind:open={getOpen, setOpen}
    onOpenChangeComplete={handleOpenChangeComplete}
    {...delayDuration !== undefined ? { delayDuration } : {}}
    {...restProps}
  >
    {@render children?.()}
  </TooltipPrimitive.Root>
{:else}
  <TooltipPrimitive.Provider delayDuration={delayDuration ?? 0}>
    <TooltipPrimitive.Root
      bind:open={getOpen, setOpen}
      onOpenChangeComplete={handleOpenChangeComplete}
      delayDuration={delayDuration ?? 0}
      {...restProps}
    >
      {@render children?.()}
    </TooltipPrimitive.Root>
  </TooltipPrimitive.Provider>
{/if}
