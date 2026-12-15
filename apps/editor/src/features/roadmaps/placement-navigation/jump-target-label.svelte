<script lang="ts" module>
  import type { JumpTargetSummary } from "./jump-targets"

  export interface JumpTargetLabelProps {
    summary: JumpTargetSummary
    inMenu?: boolean
  }
</script>

<script lang="ts">
  import { TriangleAlert } from "@lucide/svelte"

  import UnpublishedDot from "@/components/layout/unpublished-dot.svelte"
  import { useTranslation } from "@/i18n"
  import { cn } from "@/lib/utils"

  import { jumpTargetName } from "./jump-targets"

  /**
   * A jump target as a menu item or link shows it (STY-053 S2): its name, the unplaced
   * items' warning icon, its count and a dot while it holds a pending change, as flex
   * children of what holds them, the count pushed to the end where there is room. A
   * screen reader reads one phrase instead: "Now, 7 items, unpublished changes".
   *
   * In the menu (`inMenu`, STY-084) the rows form columns: the menu owns the leading mark,
   * the warning icon among them, and each row keeps the dot's place, hidden where nothing
   * is pending. In a row of links, which wrap and form none, the warning icon leads the
   * name and the dot shows only when pending.
   */
  const { summary, inMenu = false }: JumpTargetLabelProps = $props()

  const translation = useTranslation()
  const name = $derived(jumpTargetName(summary.target, translation.t))
</script>

{#if !inMenu && summary.target === "unplaced"}
  <TriangleAlert aria-hidden="true" class="text-status-warning-fg" />
{/if}
<span aria-hidden="true">{name}</span>
<span
  aria-hidden="true"
  class="ms-auto inline-grid min-w-5.5 place-items-center rounded-full bg-status-neutral-bg px-1.5 text-body-xs font-bold text-status-neutral-fg"
>
  {summary.count}
</span>
{#if summary.pending || inMenu}
  <UnpublishedDot
    class={cn("bg-status-info-border", !summary.pending && "invisible")}
  />
{/if}
<span class="sr-only">
  {translation.t(
    summary.pending
      ? "roadmaps.jumpTo.targetPending"
      : "roadmaps.jumpTo.target",
    { name, count: summary.count },
  )}
</span>
