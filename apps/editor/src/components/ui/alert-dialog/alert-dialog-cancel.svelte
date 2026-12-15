<script lang="ts">
  import { AlertDialog as AlertDialogPrimitive } from "bits-ui"

  import { cn } from "@/lib/utils"

  import { Button } from "../button"
  import type { ButtonSize, ButtonVariant } from "../button/button-variants"

  type AlertDialogCancelProps = Omit<
    AlertDialogPrimitive.CancelProps,
    "class" | "child"
  > & {
    class?: string | undefined
    variant?: ButtonVariant
    size?: ButtonSize
  }

  let {
    class: className,
    variant = "secondary",
    size = "default",
    disabled = false,
    ref = $bindable(null),
    children,
    ...restProps
  }: AlertDialogCancelProps = $props()
</script>

<AlertDialogPrimitive.Cancel
  bind:ref
  data-slot="alert-dialog-cancel"
  {disabled}
  {...restProps}
>
  {#snippet child({ props })}
    <Button
      {...props}
      {variant}
      {size}
      class={cn(
        typeof props.class === "string" ? props.class : undefined,
        className,
      )}
    >
      {@render children?.()}
    </Button>
  {/snippet}
</AlertDialogPrimitive.Cancel>
