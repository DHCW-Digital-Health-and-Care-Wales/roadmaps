<script lang="ts">
  import { TriangleAlert } from "@lucide/svelte"

  import { Badge } from "@/components/ui/badge"
  import type { Roadmap } from "@/domain/roadmap/roadmap"
  import { useTranslation } from "@/i18n"

  interface ListMismatchBadgesProps {
    roadmap: Pick<Roadmap, "outOfStep" | "familyNotListed">
    /** For a card that names each badge in its link's description, as `${id}-<flag>`. */
    id?: string | undefined
  }

  /**
   * Says a roadmap is out of step with its family or category list, or that its family
   * isn't in the family list (STY-027 S4, S8), on its card and its page. Nothing otherwise.
   */
  const { roadmap, id }: ListMismatchBadgesProps = $props()

  const translation = useTranslation()
</script>

{#if roadmap.outOfStep}
  <Badge id={id ? `${id}-outOfStep` : undefined} variant="warning">
    <TriangleAlert data-icon="inline-start" aria-hidden="true" />
    {translation.t("roadmaps.lists.outOfStep")}
  </Badge>
{/if}
{#if roadmap.familyNotListed}
  <Badge id={id ? `${id}-familyNotListed` : undefined} variant="warning">
    <TriangleAlert data-icon="inline-start" aria-hidden="true" />
    {translation.t("roadmaps.lists.familyNotListed")}
  </Badge>
{/if}
