<script lang="ts">
  import { Dialog as DialogPrimitive } from "bits-ui"

  import { cn } from "@/lib/utils"

  type SheetTitleProps = Omit<DialogPrimitive.TitleProps, "class" | "child"> & {
    class?: string | undefined
  }

  let {
    class: className,
    ref = $bindable(null),
    children,
    ...restProps
  }: SheetTitleProps = $props()
</script>

<DialogPrimitive.Title bind:ref data-slot="sheet-title" {...restProps}>
  {#snippet child({ props })}
    {@const headingProps = {
      ...props,
      role: undefined,
      "aria-level": undefined,
    }}
    <h2 {...headingProps} class={cn(className)}>
      {@render children?.()}
    </h2>
  {/snippet}
</DialogPrimitive.Title>
