<script lang="ts">
  import { Button } from "../button"
  import {
    createSheetHandle,
    Sheet,
    SheetClose,
    SheetContent,
    SheetTitle,
    SheetTrigger,
  } from "./index"

  const {
    skipFinalFocus = false,
    mountSheet = true,
    onOpenChange,
    onOpenChangeComplete,
  }: {
    skipFinalFocus?: boolean
    mountSheet?: boolean
    onOpenChange?: (open: boolean) => void
    onOpenChangeComplete?: (open: boolean) => void
  } = $props()

  const drawer = createSheetHandle()
</script>

<SheetTrigger handle={drawer}>
  {#snippet child({ props })}
    <Button {...props} variant="header">Header menu</Button>
  {/snippet}
</SheetTrigger>
<SheetTrigger handle={drawer}>
  {#snippet child({ props })}
    <Button {...props} variant="secondary">Sticky menu</Button>
  {/snippet}
</SheetTrigger>
{#if mountSheet}
  <Sheet handle={drawer} {onOpenChange} {onOpenChangeComplete}>
    <SheetContent finalFocus={() => !skipFinalFocus}>
      <SheetTitle>Menu</SheetTitle>
      <SheetClose>
        {#snippet child({ props })}
          <Button {...props} variant="secondary">Close menu</Button>
        {/snippet}
      </SheetClose>
    </SheetContent>
  </Sheet>
{/if}
