<script lang="ts">
  import type { Roadmap } from "@/domain/roadmap/roadmap"
  import { formatCalendarDate, useTranslation } from "@/i18n"

  import { useContent } from "../hooks/use-content.svelte.ts"

  interface RoadmapFactsProps {
    /** The roadmap as shown, pending edits applied. */
    roadmap: Roadmap
  }

  /**
   * A roadmap's facts, as items of the list under its title (STY-065 S2): its status,
   * read "Status:" then its label so it is not taken for the service's phase, its product
   * lead and when it was last updated, each only when it has one. Plain text in the
   * muted colour, the status label alone bold and in the text's colour.
   */
  const { roadmap }: RoadmapFactsProps = $props()

  const translation = useTranslation()
  const content = useContent()

  const status = $derived(
    roadmap.statusLabel ? content(roadmap.statusLabel) : null,
  )
  const updated = $derived(
    roadmap.lastUpdated === null
      ? undefined
      : formatCalendarDate(roadmap.lastUpdated, translation.t),
  )
</script>

{#if status}
  <li class="text-muted-foreground">
    {translation.t("roadmaps.facts.status")}
    <span lang={status.lang} class="font-bold text-foreground">
      {status.text}
    </span>
  </li>
{/if}
{#if roadmap.productLead !== null}
  <li class="wrap-anywhere text-muted-foreground">
    {translation.t("roadmaps.facts.productLead", { name: roadmap.productLead })}
  </li>
{/if}
{#if updated}
  <li class="text-muted-foreground">
    {translation.t("roadmaps.facts.updated", { date: updated })}
  </li>
{/if}
