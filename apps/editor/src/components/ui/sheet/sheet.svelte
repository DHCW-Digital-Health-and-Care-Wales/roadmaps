<script lang="ts">
  // Deviates from upstream shadcn (ADR-010): imports cn from @/lib/utils. It is the
  // dialog's dimmed page (`bg-overlay`, no backdrop blur) with a panel along the screen's
  // left edge, the only side the app uses (STY-054's navigation drawer); upstream's other
  // sides, header, footer and description are gone. The panel's colours are its user's:
  // the drawer is navy, as the navigation is. Upstream's corner close button carries copy,
  // which `components/ui` never does, so its user draws its own `SheetClose`. It slides
  // 2.5rem as it fades, animated as the dialog and the menus are and stilled under reduced
  // motion by `globals.css`.
  import { Dialog as DialogPrimitive } from "bits-ui"
  import { untrack } from "svelte"

  import { setSheetContext, type SheetHandle } from "./sheet-handle.svelte"

  type SheetProps = Omit<
    DialogPrimitive.RootProps,
    "open" | "onOpenChange" | "onOpenChangeComplete"
  > & {
    handle?: SheetHandle | undefined
    open?: boolean | undefined
    onOpenChange?: ((open: boolean) => void) | undefined
    onOpenChangeComplete?: ((open: boolean) => void) | undefined
  }

  let {
    handle,
    open = $bindable<boolean | undefined>(undefined),
    onOpenChange,
    onOpenChangeComplete,
    children,
  }: SheetProps = $props()

  setSheetContext(untrack(() => handle))

  let uncontrolledOpen = $state(false)

  $effect.pre(() =>
    handle?.subscribe((next) => {
      onOpenChange?.(next)
    }),
  )
</script>

<DialogPrimitive.Root
  bind:open={
    () => (handle ? handle.isOpen : (open ?? uncontrolledOpen)),
    (next) => {
      if (handle) {
        handle.setOpen(next)
        return
      }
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
