<script lang="ts">
  import { TriangleAlert } from "@lucide/svelte"

  import { Badge } from "@/components/ui/badge"
  import { useTranslation } from "@/i18n"
  import { cn } from "@/lib/utils"

  interface HorizonFlagProps {
    /** The item's horizon as written: empty for none. */
    writtenHorizon: string
    /**
     * On one line, cut with an ellipsis where its room runs out, as in a desktop's compact
     * row (STY-067 S4); its whole text is still its own. Otherwise it wraps.
     */
    cut?: boolean | undefined
  }

  /**
   * What is wrong with an unplaced item's horizon, as written (STY-021 D4): none, or one
   * the public site does not recognise. On a card, a compact row and an opened row.
   */
  const { writtenHorizon, cut = false }: HorizonFlagProps = $props()

  const translation = useTranslation()
</script>

<Badge variant="warning" class={cn(cut && "min-w-0 shrink")}>
  <TriangleAlert data-icon="inline-start" aria-hidden="true" />
  <span class={cn(cut && "truncate")}>
    {writtenHorizon === ""
      ? translation.t("roadmaps.items.unplaced.noHorizon")
      : translation.t("roadmaps.items.unplaced.unknownHorizon", {
          horizon: writtenHorizon,
        })}
  </span>
</Badge>
