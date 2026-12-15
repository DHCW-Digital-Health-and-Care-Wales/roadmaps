<script lang="ts">
  import { AlertDialog as AlertDialogPrimitive } from "bits-ui"

  import { cn } from "@/lib/utils"

  type AlertDialogTitleProps = Omit<
    AlertDialogPrimitive.TitleProps,
    "class" | "child"
  > & {
    class?: string | undefined
  }

  let {
    class: className,
    ref = $bindable(null),
    children,
    ...restProps
  }: AlertDialogTitleProps = $props()
</script>

<AlertDialogPrimitive.Title
  bind:ref
  data-slot="alert-dialog-title"
  {...restProps}
>
  {#snippet child({ props })}
    {@const headingProps = {
      ...props,
      role: undefined,
      "aria-level": undefined,
    }}
    <h2 {...headingProps} class={cn("text-heading-m text-pretty", className)}>
      {@render children?.()}
    </h2>
  {/snippet}
</AlertDialogPrimitive.Title>
