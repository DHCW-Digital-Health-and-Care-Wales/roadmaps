<script lang="ts" module>
  import type { Snippet } from "svelte"

  export interface StatusPanelProps {
    /** Optional: the compact form passes none. */
    icon?: Snippet | undefined
    title: string
    /** The title's heading level: `h1` when the panel is the whole page. */
    titleAs?: "h1" | "h2" | undefined
    description: string
    /** Buttons or links, e.g. Retry. */
    action?: Snippet | undefined
    /**
     * A short panel with a dashed outline, for an absence among a page's other content
     * (STY-042 S2), rather than a filled one that stands in for the page.
     */
    compact?: boolean | undefined
  }
</script>

<script lang="ts">
  import {
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
  } from "@/components/ui/empty"
  import { cn } from "@/lib/utils"

  /** A calm, centred message in place of content: empty, not found or locked. */
  const {
    icon,
    title,
    titleAs = "h2",
    description,
    action,
    compact = false,
  }: StatusPanelProps = $props()
</script>

<Empty class={cn("border", !compact && "min-h-72 border-solid bg-card py-12")}>
  <EmptyHeader>
    {#if icon}
      <EmptyMedia
        aria-hidden="true"
        class="size-12 rounded-lg border bg-muted text-muted-foreground [&_svg]:size-5"
      >
        {@render icon()}
      </EmptyMedia>
    {/if}
    <svelte:element this={titleAs} class="text-heading-m">
      {title}
    </svelte:element>
    <EmptyDescription class="text-pretty">
      {description}
    </EmptyDescription>
  </EmptyHeader>
  {#if action}
    <EmptyContent>{@render action()}</EmptyContent>
  {/if}
</Empty>
