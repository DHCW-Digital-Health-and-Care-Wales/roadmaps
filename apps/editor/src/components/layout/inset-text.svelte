<script lang="ts" module>
  /** The border's colour: neutral, or a status's for a passage about one. */
  const toneClasses = {
    neutral: "border-input",
    info: "border-status-info-border",
  } as const

  export type InsetTextTone = keyof typeof toneClasses
</script>

<script lang="ts">
  import type { Snippet } from "svelte"
  import type { HTMLAttributes } from "svelte/elements"

  import { cn } from "@/lib/utils"

  export type InsetTextProps = Omit<HTMLAttributes<HTMLDivElement>, "class"> & {
    tone?: InsetTextTone | undefined
    class?: string | undefined
    children?: Snippet
  }

  /**
   * DHCW's inset text: a block of supporting text set off by a thick left border (the
   * `nhsw-inset-text` of the pinned release). Use it for a passage that belongs to the page
   * but is not its main flow, such as a note about where the data comes from.
   */
  const {
    tone = "neutral",
    class: className,
    children,
    ...restProps
  }: InsetTextProps = $props()
</script>

<div
  data-slot="inset-text"
  class={cn(
    "max-w-2xl border-l-8 py-4 pr-4 pl-6 text-body [&>:last-child]:mb-0",
    toneClasses[tone],
    className,
  )}
  {...restProps}
>
  {@render children?.()}
</div>
