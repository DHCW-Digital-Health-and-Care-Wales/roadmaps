<script lang="ts">
  import { cva, type VariantProps } from "class-variance-authority"
  import type { Snippet } from "svelte"
  import type { HTMLAttributes } from "svelte/elements"

  import { cn } from "@/lib/utils"

  const emptyMediaVariants = cva(
    "mb-2 flex shrink-0 items-center justify-center [&_svg]:pointer-events-none [&_svg]:shrink-0",
    {
      variants: {
        variant: {
          default: "bg-transparent",
          icon: "flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground [&_svg:not([class*='size-'])]:size-4",
        },
      },
      defaultVariants: {
        variant: "default",
      },
    },
  )

  type EmptyMediaProps = Omit<HTMLAttributes<HTMLDivElement>, "class"> &
    VariantProps<typeof emptyMediaVariants> & {
      class?: string | undefined
      ref?: HTMLDivElement | null
      children?: Snippet
    }

  let {
    class: className,
    variant = "default",
    ref = $bindable(null),
    children,
    ...restProps
  }: EmptyMediaProps = $props()
</script>

<div
  bind:this={ref}
  data-slot="empty-icon"
  data-variant={variant}
  class={cn(emptyMediaVariants({ variant }), className)}
  {...restProps}
>
  {@render children?.()}
</div>
