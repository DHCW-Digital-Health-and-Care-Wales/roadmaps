<script lang="ts">
  import { Dialog as DialogPrimitive } from "bits-ui"

  import { cn } from "@/lib/utils"

  type SheetCloseProps = Omit<DialogPrimitive.CloseProps, "class"> & {
    class?: string | undefined
  }

  let {
    class: className,
    ref = $bindable(null),
    ...restProps
  }: SheetCloseProps = $props()
</script>

<DialogPrimitive.Close
  bind:ref
  data-slot="sheet-close"
  class={cn(className)}
  {...restProps}
/>
