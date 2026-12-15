<script lang="ts">
  import { Dialog as DialogPrimitive } from "bits-ui"

  import { cn } from "@/lib/utils"

  import { Button } from "../button"
  import type { ButtonSize, ButtonVariant } from "../button/button-variants"

  type DialogCloseProps = Omit<
    DialogPrimitive.CloseProps,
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
  }: DialogCloseProps = $props()
</script>

<DialogPrimitive.Close
  bind:ref
  data-slot="dialog-close"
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
</DialogPrimitive.Close>
