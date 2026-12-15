<script lang="ts">
  import { ArrowRightLeft } from "@lucide/svelte"

  import { Button } from "@/components/ui/button"
  import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
  } from "@/components/ui/dropdown-menu"
  import {
    ROADMAP_PLACEMENTS,
    type RoadmapPlacement,
  } from "@/domain/roadmap/roadmap-placement"
  import { useTranslation } from "@/i18n"
  import { cn } from "@/lib/utils"

  import type { OrderMove } from "./pending-orders"

  /** An item's place in its placement's order, as its Move menu offers to change it. */
  interface MenuPosition {
    /** Its 0-based place among the placement's items, as the page shows them. */
    at: number
    /** How many items the placement shows. */
    count: number
    /** Held, though focusable: the order can't be changed for now (STY-050 S15). */
    held: boolean
  }

  interface MoveMenuProps {
    /** What is moved, for assistive technology: "Move First item". */
    subject: string
    /** Where the item is shown now; `null` while unplaced. */
    placement: RoadmapPlacement | null
    /**
     * Its position, when it can change: in a placement that shows two items or more
     * (STY-050 S1).
     */
    position?: MenuPosition | undefined
    ref?: HTMLButtonElement | null | undefined
    /** Held shut, though focusable: the item can't be moved for now. */
    disabled?: boolean | undefined
    /** Its icon alone, still named "Move", as on a phone's compact row (STY-067 S5). */
    iconOnly?: boolean | undefined
    onMove: (placement: RoadmapPlacement) => void
    onReorder: (to: OrderMove) => void
  }

  /** Each choice of position with its copy, in the order the menu lists them. */
  const ORDER_MOVES = [
    ["top", "roadmaps.edit.order.toTop"],
    ["up", "roadmaps.edit.order.upOne"],
    ["down", "roadmaps.edit.order.downOne"],
    ["bottom", "roadmaps.edit.order.toBottom"],
  ] as const satisfies readonly (readonly [OrderMove, string])[]

  /**
   * "Move", a menu of every other placement by its heading, in page order (STY-031 S2):
   * an unplaced item is offered all six, and no choice unplaces one. Above them, for an
   * item with a `position`, its position in its placement, in numerals (D7), and where
   * it can go there: "To the top" and "Up one" unless it is first, "Down one" and "To
   * the bottom" unless it is last (STY-050 S1).
   */
  let {
    subject,
    placement,
    position,
    ref = $bindable(null),
    disabled = false,
    iconOnly = false,
    onMove,
    onReorder,
  }: MoveMenuProps = $props()

  const translation = useTranslation()
  const first = $derived(position?.at === 0)
  const last = $derived(position?.at === (position?.count ?? 0) - 1)
  const orderMoves = $derived(
    ORDER_MOVES.filter(([to]) =>
      to === "top" || to === "up" ? !first : !last,
    ),
  )
  const otherPlacements = $derived(
    ROADMAP_PLACEMENTS.filter((each) => each !== placement),
  )
</script>

<DropdownMenu>
  <DropdownMenuTrigger {disabled}>
    {#snippet child({ props })}
      <Button
        {...props}
        bind:ref
        variant="secondary"
        size={iconOnly ? "icon-sm" : "sm"}
        {disabled}
        focusableWhenDisabled
      >
        <ArrowRightLeft data-icon="inline-start" aria-hidden="true" />
        <span class={cn(iconOnly && "sr-only")}>
          {translation.t("roadmaps.edit.move")}
        </span>
        <span class="sr-only">{subject}</span>
      </Button>
    {/snippet}
  </DropdownMenuTrigger>
  <DropdownMenuContent align="end" class="w-auto">
    {#if position && placement}
      <DropdownMenuGroup>
        <DropdownMenuLabel>
          {translation.t("roadmaps.edit.order.position", {
            placement: translation.t(`roadmaps.items.placements.${placement}`),
            position: position.at + 1,
            count: position.count,
          })}
        </DropdownMenuLabel>
        {#each orderMoves as [to, label] (to)}
          <DropdownMenuItem
            disabled={position.held}
            onSelect={() => {
              onReorder(to)
            }}
          >
            {translation.t(label)}
          </DropdownMenuItem>
        {/each}
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
    {/if}
    <DropdownMenuGroup>
      <DropdownMenuLabel>
        {translation.t("roadmaps.edit.moveTo")}
      </DropdownMenuLabel>
      {#each otherPlacements as each (each)}
        <DropdownMenuItem
          onSelect={() => {
            onMove(each)
          }}
        >
          {translation.t(`roadmaps.items.placements.${each}`)}
        </DropdownMenuItem>
      {/each}
    </DropdownMenuGroup>
  </DropdownMenuContent>
</DropdownMenu>
