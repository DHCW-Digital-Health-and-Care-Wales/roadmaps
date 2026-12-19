import { type RefObject, useRef } from "react"

import { cn } from "@/lib/utils"

import type { PublishedStateTrigger } from "../editing/published-state-action"
import type { ItemsView } from "../hooks/use-items-view"
import { JumpToMenu } from "../placement-navigation/jump-to-menu"
import type { PlacementNavigation } from "../placement-navigation/use-placement-navigation"
import { AddItemButton } from "./add-item-button"
import { ItemsViewSwitch } from "./items-view-switch"
import { RefreshButton } from "./refresh-button"
import { type AssignedLeadsEntry, RoadmapMoreMenu } from "./roadmap-more-menu"

interface RoadmapHeaderControlsClasses {
  readonly controls: string
  readonly addItem: string
  readonly more: string
  readonly jumpTo: string
  readonly jumpToAlone: string
}

interface RoadmapHeaderControlsProps {
  readonly layoutClasses: RoadmapHeaderControlsClasses
  readonly stuck: boolean
  readonly phone: boolean
  readonly tablet: boolean
  readonly canEdit: boolean
  readonly canPublish: boolean
  readonly notPublished: boolean
  readonly publishedState: PublishedStateTrigger
  readonly assignedLeads?: AssignedLeadsEntry | undefined
  readonly fetching: boolean
  readonly onRefresh: () => void
  readonly onEditRoadmap: (from: HTMLElement | null) => void
  readonly addItemButton: RefObject<HTMLButtonElement | null>
  readonly canAddItem: boolean
  readonly onAddItem: () => void
  readonly navigation?: PlacementNavigation | undefined
  readonly itemsView: ItemsView
  readonly onChooseView: (view: ItemsView) => void
}

/**
 * The published-state item inside More: omitted without `canPublish`, and held by the
 * Not published notice rather than More while unstuck at the top of the page (STY-059 D7).
 */
function moreMenuPublishedState({
  canPublish,
  notPublished,
  stuck,
  publishedState,
}: Pick<
  RoadmapHeaderControlsProps,
  "canPublish" | "notPublished" | "stuck" | "publishedState"
>): PublishedStateTrigger | null {
  if (!canPublish || (notPublished && !stuck)) return null
  return publishedState
}

/**
 * The action strip of `RoadmapHeader`: "Add an item", "More" (or standalone "Refresh"
 * for a read-only member when More has nothing else to hold, handing focus across the
 * swap via `useFocusHandOff`), and below a tablet's width the "Jump to" and view-switch
 * controls. Stays mounted under one key across stuck and breakpoint transitions so
 * focused controls keep focus (`StickyHeader`, STY-065 D8).
 */
export function RoadmapHeaderControls({
  layoutClasses,
  stuck,
  phone,
  tablet,
  canEdit,
  canPublish,
  notPublished,
  publishedState,
  assignedLeads,
  fetching,
  onRefresh,
  onEditRoadmap,
  addItemButton,
  canAddItem,
  onAddItem,
  navigation,
  itemsView,
  onChooseView,
}: RoadmapHeaderControlsProps) {
  const handOffFocus = useFocusHandOff()
  // From a tablet's width, once stuck, the choice of view is More's while the
  // items show under their headings: the page's switch is beside the first.
  const viewChoice =
    stuck && tablet && navigation
      ? { current: itemsView, onChoose: onChooseView }
      : undefined
  const readOnly = !canEdit && !canPublish
  const offersMore =
    !readOnly || viewChoice !== undefined || assignedLeads !== undefined
  const compactMore = stuck ? phone : !tablet
  const moreOrRefresh = offersMore ? (
    <RoadmapMoreMenu
      fetching={fetching}
      onRefresh={onRefresh}
      onEdit={canEdit ? onEditRoadmap : undefined}
      compact={compactMore}
      className={layoutClasses.more}
      publishedState={moreMenuPublishedState({
        canPublish,
        notPublished,
        stuck,
        publishedState,
      })}
      viewChoice={viewChoice}
      assignedLeads={assignedLeads}
    />
  ) : (
    <RefreshButton
      fetching={fetching}
      onRefresh={onRefresh}
      className={layoutClasses.more}
    />
  )
  const swapKey = offersMore ? "more" : "refresh"
  const jumpClasses = canEdit ? layoutClasses.jumpTo : layoutClasses.jumpToAlone

  return (
    <div className={layoutClasses.controls}>
      {canEdit && (
        <AddItemButton
          ref={addItemButton}
          compact={stuck && phone}
          disabled={!canAddItem}
          onAdd={onAddItem}
          className={layoutClasses.addItem}
        />
      )}
      {readOnly ? (
        // A read-only member's Refresh and More swap as the header sticks with a
        // view to choose, or as "Assigned leads" comes or goes: focus on the one
        // going goes to the one coming.
        <span key={swapKey} ref={handOffFocus} className="contents">
          {moreOrRefresh}
        </span>
      ) : (
        moreOrRefresh
      )}
      {!tablet && (
        // "Jump to" fills the room up to "Compact view", at the row's end.
        <div className={cn("flex min-w-0 justify-end gap-3", jumpClasses)}>
          {navigation && <JumpToMenu navigation={navigation} />}
          <ItemsViewSwitch view={itemsView} onChoose={onChooseView} single />
        </div>
      )}
    </div>
  )
}

/**
 * The ref for a holder that another, keyed apart, replaces: focus inside the one going
 * moves to the first button of the one coming, as `StickyHeader` keeps focus on a
 * control that stays. The holder going lets go of its ref before it leaves the page,
 * and the one coming takes it before the page is drawn. For one pair of holders only:
 * a holder that goes with none coming leaves the hand-off for the next one.
 */
function useFocusHandOff() {
  const handingOffRef = useRef(false)
  return (holder: HTMLElement | null) => {
    if (!holder) return
    if (handingOffRef.current) {
      handingOffRef.current = false
      holder.querySelector("button")?.focus({ preventScroll: true })
    }
    return () => {
      handingOffRef.current = holder.contains(document.activeElement)
    }
  }
}
