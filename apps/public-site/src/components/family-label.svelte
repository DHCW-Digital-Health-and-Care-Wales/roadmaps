<script lang="ts">
  import type { Snippet } from "svelte"
  import type { RoadmapMeta } from "../lib/types"
  import ContentText from "./content-text.svelte"

  /**
   * A roadmap's family name beside a swatch in the roadmap's colour, shared by
   * the landing page card and the roadmap page so the two always match.
   * `children` go straight after the name, inside the same text span.
   */
  interface Props {
    meta: Pick<RoadmapMeta, "family" | "colour">
    as?: "p" | "span"
    class?: string
    children?: Snippet | undefined
  }

  const { meta, as = "p", class: className = "", children }: Props = $props()
</script>

<svelte:element
  this={as}
  class="flex items-center gap-2 text-sm font-medium text-ink-700 {className}"
>
  <span
    aria-hidden="true"
    class="h-3 w-3 shrink-0 rounded-xs border border-black/10"
    style:background-color={meta.colour}
  ></span><span>
    <ContentText value={meta.family} />{#if children}{@render children()}{/if}
  </span>
</svelte:element>
