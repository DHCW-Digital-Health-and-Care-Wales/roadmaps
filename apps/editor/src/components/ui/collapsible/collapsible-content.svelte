<script lang="ts">
  import { Collapsible as CollapsiblePrimitive } from "bits-ui"

  import { cn } from "@/lib/utils"

  import { cssomStyle, stripStyleProp } from "../csp-style"

  type CollapsibleContentProps = Omit<
    CollapsiblePrimitive.ContentProps,
    "class"
  > & {
    class?: string | undefined
  }

  let {
    class: className,
    ref = $bindable(null),
    child: customChild,
    children,
    ...restProps
  }: CollapsibleContentProps = $props()
</script>

<CollapsiblePrimitive.Content
  bind:ref
  data-slot="collapsible-content"
  {...restProps}
>
  {#snippet child({ props, open })}
    {#if open}
      {#if customChild}
        {@render customChild({
          props: {
            ...stripStyleProp(props),
            // `{#if open}` already unmounts closed content; drop bits-ui's transient
            // PresenceManager `hidden` so controls mounting on open can take focus at once.
            hidden: undefined,
            "data-open": "",
            class: cn(
              typeof props.class === "string" ? props.class : undefined,
              className,
            ),
          },
          open,
        })}
      {:else}
        <div
          {@attach cssomStyle(props.style)}
          {...stripStyleProp(props)}
          hidden={undefined}
          data-open=""
          class={cn(
            typeof props.class === "string" ? props.class : undefined,
            className,
          )}
        >
          {@render children?.()}
        </div>
      {/if}
    {/if}
  {/snippet}
</CollapsiblePrimitive.Content>
