<script lang="ts" module>
  import type { Roadmap } from "@/domain/roadmap/roadmap"

  import type { WorkspaceLinks } from "../navigation/workspace-links.svelte.ts"

  export interface RoadmapLinkListProps {
    /** The roadmaps, in the order shown. */
    roadmaps: readonly Roadmap[]
    /** Where a roadmap's link leads: its tenant's roadmap page. */
    linkTo: WorkspaceLinks["roadmap"]
    /** All the roadmaps show, past the first three. */
    expanded: boolean
    onToggle: () => void
    /**
     * The toggle's accessible names, which say whose roadmaps it shows (WCAG 2.5.3): each
     * contains the visible `Show all N` or `Show fewer`.
     */
    toggleNames: { showAll: string; showFewer: string }
  }
</script>

<script lang="ts">
  import { ChevronDown } from "@lucide/svelte"

  import { textLinkClasses } from "@/components/layout/text-link-classes"
  import { Button } from "@/components/ui/button"
  import { useTranslation } from "@/i18n"
  import { cn } from "@/lib/utils"

  import ContentText from "./content-text.svelte"

  /** How many roadmaps show before `Show all` (STY-182 1B3, STY-170 D14). */
  const SHOWN = 3

  /**
   * Roadmaps as plain links to their pages, the first three until `Show all`, shared by a
   * member's `Assigned roadmaps` on Members and the reader's on Account (STY-170 D14): no
   * swatch and no tag, as the list only leads to each roadmap. Passive only: nothing here
   * assigns.
   */
  const {
    roadmaps,
    linkTo,
    expanded,
    onToggle,
    toggleNames,
  }: RoadmapLinkListProps = $props()

  const translation = useTranslation()
  const more = $derived(roadmaps.length > SHOWN)
  const shown = $derived(
    more && !expanded ? roadmaps.slice(0, SHOWN) : roadmaps,
  )
</script>

<!-- A title of one long word wraps rather than widen a phone card. -->
<div class="flex min-w-0 flex-col items-start gap-2.5 wrap-anywhere">
  <ul class="flex flex-col gap-1.5">
    {#each shown as roadmap (roadmap.id)}
      <li>
        <a href={linkTo(roadmap.id)} class={textLinkClasses}>
          <ContentText value={roadmap.title} />
        </a>
      </li>
    {/each}
  </ul>
  {#if more}
    <Button
      type="button"
      variant="subtle"
      size="sm"
      aria-label={expanded ? toggleNames.showFewer : toggleNames.showAll}
      onclick={onToggle}
    >
      {expanded
        ? translation.t("roadmaps.linkList.showFewer")
        : translation.t("roadmaps.linkList.showAll", {
            total: roadmaps.length,
          })}
      <ChevronDown
        data-icon="inline-end"
        aria-hidden="true"
        class={cn("transition-transform", expanded && "rotate-180")}
      />
    </Button>
  {/if}
</div>
