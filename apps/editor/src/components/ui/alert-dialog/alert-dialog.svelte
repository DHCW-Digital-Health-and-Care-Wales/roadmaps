<script lang="ts">
  // Deviates from upstream shadcn (ADR-010): imports cn from @/lib/utils. The look is DHCW's
  // timeout dialog (src/components/content/_timeout-modal.scss at the pinned release): at
  // most 25rem wide, 24px padding, a grey border, square 4px corners and a dimmed page
  // (`bg-overlay`, its backdrop), with the popup shadow menus use. The header and footer are
  // left-aligned at every width, the title is DHCW's `text-heading-m` and the description
  // body text; buttons sit inline in their DOM order, wrapping on a phone. A dialog taller
  // than the screen, as one that lists what it changes can be, scrolls. Upstream's `size`
  // prop, `AlertDialogMedia`, backdrop blur and muted footer band are gone.
  // `AlertDialogCancel` is the secondary button (upstream's `outline` variant no longer
  // exists). `AlertDialogTrigger` and `AlertDialogAction`, which nothing uses, are left out
  // (knip).
  import { AlertDialog as AlertDialogPrimitive } from "bits-ui"

  type AlertDialogProps = Omit<
    AlertDialogPrimitive.RootProps,
    "open" | "onOpenChange" | "onOpenChangeComplete"
  > & {
    open?: boolean | undefined
    onOpenChange?: ((open: boolean) => void) | undefined
    onOpenChangeComplete?: ((open: boolean) => void) | undefined
  }

  let {
    open = $bindable<boolean | undefined>(undefined),
    onOpenChange,
    onOpenChangeComplete,
    children,
  }: AlertDialogProps = $props()

  let uncontrolledOpen = $state(false)
</script>

<AlertDialogPrimitive.Root
  bind:open={
    () => open ?? uncontrolledOpen,
    (next) => {
      if (open === undefined) {
        uncontrolledOpen = next
      } else if (!onOpenChange) {
        open = next
      }
      onOpenChange?.(next)
    }
  }
  onOpenChangeComplete={(next) => {
    onOpenChangeComplete?.(next)
  }}
>
  {@render children?.()}
</AlertDialogPrimitive.Root>
