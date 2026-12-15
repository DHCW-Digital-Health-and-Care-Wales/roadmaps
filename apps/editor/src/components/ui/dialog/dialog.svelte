<script lang="ts">
  // Deviates from upstream shadcn (ADR-010): imports cn from @/lib/utils. The look is the
  // alert dialog's, DHCW's timeout dialog (src/components/content/_timeout-modal.scss at
  // the pinned release): 24px padding, a grey border, square 4px corners, the popup shadow
  // menus use and a dimmed page (`bg-overlay`). It holds a form, so it is wider, at most
  // 32rem, and never taller than the screen. On a phone it fills the width from the foot of
  // the screen (EPC-011, _The dialogs_). `DialogTrigger`, which nothing uses, is left out
  // (knip).
  import { Dialog as DialogPrimitive } from "bits-ui"

  import { setDialogContext } from "./dialog-context"

  type DialogProps = Omit<
    DialogPrimitive.RootProps,
    "open" | "onOpenChange" | "onOpenChangeComplete"
  > & {
    open?: boolean | undefined
    onOpenChange?: ((open: boolean) => void) | undefined
    onOpenChangeComplete?: ((open: boolean) => void) | undefined
    /** When true, clicking outside the dialog does not dismiss it. */
    disablePointerDismissal?: boolean | undefined
  }

  let {
    open = $bindable<boolean | undefined>(undefined),
    onOpenChange,
    onOpenChangeComplete,
    disablePointerDismissal = false,
    children,
  }: DialogProps = $props()

  let uncontrolledOpen = $state(false)

  setDialogContext({
    get disablePointerDismissal() {
      return disablePointerDismissal
    },
  })
</script>

<DialogPrimitive.Root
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
</DialogPrimitive.Root>
