<script lang="ts">
  import { Dialog as DialogPrimitive } from "bits-ui"

  import { cn } from "@/lib/utils"

  type DialogDescriptionProps = Omit<
    DialogPrimitive.DescriptionProps,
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
  }: DialogDescriptionProps = $props()
</script>

<DialogPrimitive.Description
  bind:ref
  data-slot="dialog-description"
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
</DialogPrimitive.Description>
