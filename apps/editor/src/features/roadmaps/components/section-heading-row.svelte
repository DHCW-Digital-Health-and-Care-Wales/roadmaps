<script lang="ts">
  import type { Snippet } from "svelte"

  interface SectionHeadingRowProps {
    end?: Snippet | undefined
    children: Snippet
  }

  /**
   * A section's heading on a roadmap's page and what goes beside it, as one row that
   * wraps; `end`, when given, at the row's end, and at the end of the next line where it
   * wraps. The heading keeps its place as `end` comes and goes, so focus on it stays.
   */
  const { end, children }: SectionHeadingRowProps = $props()
</script>

<div class="flex flex-wrap items-center gap-x-3 gap-y-2">
  {@render children()}
  {#if end}
    <div class="ml-auto pl-1">{@render end()}</div>
  {/if}
</div>
