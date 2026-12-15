<script lang="ts">
  import { Tooltip as TooltipPrimitive } from "bits-ui"

  import { cn } from "@/lib/utils"

  import { cssomStyle, stripStyleProp } from "../csp-style"

  type TooltipContentProps = Omit<
    TooltipPrimitive.ContentProps,
    "class" | "child"
  > & {
    class?: string | undefined
  }

  let {
    class: className,
    side = "top",
    sideOffset = 4,
    align = "center",
    ref = $bindable(null),
    children,
    ...restProps
  }: TooltipContentProps = $props()
</script>

<TooltipPrimitive.Portal>
  <TooltipPrimitive.Content bind:ref {side} {sideOffset} {align} {...restProps}>
    {#snippet child({ props, wrapperProps, open })}
      <div
        {@attach cssomStyle(wrapperProps.style)}
        {...stripStyleProp(wrapperProps)}
        class={cn(
          typeof wrapperProps.class === "string"
            ? wrapperProps.class
            : undefined,
          "isolate z-50",
        )}
      >
        <div
          {@attach cssomStyle(props.style)}
          {...stripStyleProp(props)}
          data-slot="tooltip-content"
          data-open={open ? "" : undefined}
          data-closed={!open ? "" : undefined}
          class={cn(
            "w-fit max-w-xs rounded-lg bg-foreground px-3 py-1.5 text-body-xs text-background shadow-popup duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
            className,
          )}
        >
          {@render children?.()}
        </div>
      </div>
    {/snippet}
  </TooltipPrimitive.Content>
</TooltipPrimitive.Portal>
