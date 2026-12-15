<script lang="ts">
  import { AlertDialog as AlertDialogPrimitive } from "bits-ui"

  import { cn } from "@/lib/utils"

  type AlertDialogDescriptionProps = Omit<
    AlertDialogPrimitive.DescriptionProps,
    "class"
  > & {
    as?: "div" | "p"
    class?: string | undefined
  }

  let {
    as = "p",
    class: className,
    ref = $bindable(null),
    child: customChild,
    children,
    ...restProps
  }: AlertDialogDescriptionProps = $props()
</script>

<AlertDialogPrimitive.Description
  bind:ref
  data-slot="alert-dialog-description"
  class={cn(
    "text-body text-pretty *:[a]:underline *:[a]:underline-offset-3",
    className,
  )}
  {...restProps}
>
  {#snippet child({ props })}
    {#if customChild}
      {@render customChild({ props })}
    {:else}
      <svelte:element this={as} {...props}>
        {@render children?.()}
      </svelte:element>
    {/if}
  {/snippet}
</AlertDialogPrimitive.Description>
