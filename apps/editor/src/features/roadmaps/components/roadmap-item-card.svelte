<script lang="ts">
  import type { Snippet } from "svelte"

  import type { Organisation } from "@/domain/roadmap/organisation"
  import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
  import { cn } from "@/lib/utils"

  import ContentText from "./content-text.svelte"
  import HorizonFlag from "./horizon-flag.svelte"
  import ItemFields from "./item-fields.svelte"
  import { STRUCK_TEXT_CLASSES } from "./struck-text"

  interface RoadmapItemCardProps {
    item: RoadmapItem
    /** The organisation list, which the item's `organisationIds` name (ADR-014). */
    organisations: readonly Organisation[]
    /** Controls at the foot of the card, such as Edit. */
    actions?: Snippet | undefined
    /**
     * Whether its text is struck through, as an item removed and not yet published is
     * (STY-049 S2): its controls are not.
     */
    struck?: boolean | undefined
    /**
     * Whether it is the item last moved (STY-071): the mark's edge round the card. Its label
     * is with the pending tag at the foot (`actions`, STY-075 S1).
     */
    marked?: boolean | undefined
    /**
     * The view transition name its travel after a move pairs it by (STY-072,
     * `travelNames`); with the moved `marked`, it travels raised above the others.
     */
    travelName?: string | undefined
    /** Focus has come to one of its controls (bubbling focusin). */
    onfocusin?:
      | ((event: FocusEvent & { currentTarget: HTMLLIElement }) => void)
      | undefined
  }

  /**
   * A roadmap item as plain text (ADR-011), as the Cards view shows it: its title as a
   * heading, an unplaced item's flag saying what is wrong with its horizon, then each
   * field it has (`ItemFields`), cut after three lines (STY-066), struck through when
   * `struck`. A `marked` card has the moved mark's edge over its own border and
   * padding, so nothing in it shifts (STY-071 S1). A list item, for a list of items.
   */
  const {
    item,
    organisations,
    actions,
    struck = false,
    marked = false,
    travelName,
    onfocusin,
  }: RoadmapItemCardProps = $props()
</script>

<li
  class={cn(
    "flex flex-col gap-3 border bg-card p-4 text-card-foreground",
    marked
      ? "relative z-1 shadow-moved-mark [view-transition-class:moved-item]"
      : "shadow-card-bar",
  )}
  style:view-transition-name={travelName}
  {onfocusin}
>
  <div class={cn("flex flex-col gap-3", struck && STRUCK_TEXT_CLASSES)}>
    <h3 class="text-heading-xs wrap-break-word whitespace-pre-line">
      <ContentText value={item.title} />
    </h3>
    {#if item.writtenHorizon !== null}
      <HorizonFlag writtenHorizon={item.writtenHorizon} />
    {/if}
    <ItemFields {item} {organisations} />
  </div>
  {#if actions}
    <div class="mt-auto pt-1">{@render actions()}</div>
  {/if}
</li>
