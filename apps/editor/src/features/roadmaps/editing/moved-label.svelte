<script lang="ts">
  import {
    ArrowDown,
    ArrowDownToLine,
    ArrowRightLeft,
    ArrowUp,
    ArrowUpToLine,
  } from "@lucide/svelte"

  import { Badge } from "@/components/ui/badge"
  import { useTranslation } from "@/i18n"

  import type { ItemMove } from "./moved-mark.svelte.ts"

  const ARROWS = {
    top: ArrowUpToLine,
    up: ArrowUp,
    down: ArrowDown,
    bottom: ArrowDownToLine,
    placement: ArrowRightLeft,
  } as const

  interface MovedLabelProps {
    move: ItemMove
    /**
     * Whether it is cut to its arrow and "Moved" in a list too narrow for it, as a compact
     * list is under 56rem (STY-071 S3, D6): judged by the nearest `@container`, the list's
     * own width, not the screen's. A screen reader still reads the whole label. "Placed"
     * is never cut: it is no "Moved" (D19).
     */
    shortens?: boolean | undefined
  }

  /**
   * The moved mark's label (STY-071): in the success tone, apart from the blue of pending
   * tags (D10), an arrow saying which way the item went, then "Moved up", "Moved from Now"
   * or, for an unplaced item given a placement, "Placed"; never its position (D4).
   */
  const { move, shortens = false }: MovedLabelProps = $props()

  const translation = useTranslation()
  const Arrow = $derived(ARROWS[move.kind])
  const label = $derived(
    move.kind !== "placement"
      ? translation.t(`roadmaps.edit.movedMark.${move.kind}`)
      : move.from === null
        ? translation.t("roadmaps.edit.movedMark.placed")
        : translation.t("roadmaps.edit.movedMark.from", {
            placement: translation.t(`roadmaps.items.placements.${move.from}`),
          }),
  )
  const short = $derived(
    shortens && !(move.kind === "placement" && move.from === null),
  )
</script>

<Badge variant="success">
  <Arrow data-icon="inline-start" aria-hidden="true" />{#if short}<span
      aria-hidden="true"
      class="@4xl:hidden"
    >
      {translation.t("roadmaps.edit.movedMark.short")}
    </span><span class="@max-4xl:sr-only">{label}</span>{:else}{label}{/if}
</Badge>
