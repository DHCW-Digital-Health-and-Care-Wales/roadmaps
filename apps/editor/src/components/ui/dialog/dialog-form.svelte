<script lang="ts">
  // A dialog's form, which holds its body and its footer so Done and Cancel submit it: it
  // is the column the footer is pinned in. Its header is outside it, in `DialogContent`.
  import type { Snippet } from "svelte"
  import type { HTMLFormAttributes } from "svelte/elements"

  import { cn } from "@/lib/utils"

  type DialogFormProps = Omit<HTMLFormAttributes, "class"> & {
    class?: string | undefined
    ref?: HTMLFormElement | null
    children?: Snippet
  }

  let {
    class: className,
    ref = $bindable(null),
    children,
    ...restProps
  }: DialogFormProps = $props()
</script>

<form
  bind:this={ref}
  data-slot="dialog-form"
  class={cn(
    "flex flex-col gap-4 pinned:min-h-0 pinned:grow pinned:gap-0",
    className,
  )}
  {...restProps}
>
  {@render children?.()}
</form>
