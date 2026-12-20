import { type ReactNode, type RefObject, useRef } from "react"

import { LEFT_OUT } from "@/components/layout/left-out"
import { StickyHeader } from "@/components/layout/sticky-header"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import {
  publicationState,
  type Roadmap,
  type RoadmapPublicationState,
} from "@/domain/roadmap/roadmap"
import {
  TABLET_WIDTH,
  useMediaQuery,
  WIDER_THAN_A_PHONE,
} from "@/lib/use-media-query"
import { cn } from "@/lib/utils"

import { ChangedTag } from "../editing/edit-controls"
import type { PublishedStateTrigger } from "../editing/published-state-action"
import { PublishRoadmapButton } from "../editing/published-state-dialog"
import type { ItemsView } from "../hooks/use-items-view"
import { JumpToMenu } from "../placement-navigation/jump-to-menu"
import { PlacementLinks } from "../placement-navigation/placement-links"
import type { PlacementNavigation } from "../placement-navigation/use-placement-navigation"
import { AddItemButton } from "./add-item-button"
import { ItemsViewSwitch } from "./items-view-switch"
import { ListMismatchBadges } from "./list-mismatch-badges"
import { PinnedRoadmapTitle } from "./pinned-roadmap-title"
import { PublicationStatus } from "./publication-status"
import { RefreshButton } from "./refresh-button"
import { type AssignedLeadsEntry, RoadmapMoreMenu } from "./roadmap-more-menu"

export interface RoadmapHeaderProps {
  /** The roadmap as read, with what the member may do with it (STY-139). */
  roadmap: Roadmap
  /** The title as shown, pending edits applied. */
  title: LocalisedText
  /** The title has a pending edit. */
  titleChanged: boolean
  /** The heading, where focus can be sent. */
  heading: RefObject<HTMLHeadingElement | null>
  publishedState: PublishedStateTrigger
  /** The line under the title: the roadmap's facts and its product details. */
  details: ReactNode
  /** Under the facts, who may edit the roadmap, or why the member may not (STY-180). */
  access: ReactNode
  /**
   * True when the signed-in editor currently has private edits overlaid on the roadmap
   * page in API mode (`STY-249` D3). Passed to `PublicationStatus` for `"draft-ahead"`.
   */
  hasPrivateEdits?: boolean | undefined
  /**
   * Trailing action(s) in `PublicationStatus` when published in API mode (STY-229
   * `View published version`). Ignored when unpublished (`NotPublishedNotice` keeps
   * `Publish roadmap`) and in Google Sheets mode.
   */
  publicationActions?: ReactNode
  /**
   * API-mode **History** trigger rendered in `PublicationStatus` across both
   * published (`3A1`–`3A3`) and unpublished (`3A4`) roadmaps (`STY-188` D8, D17; `STY-251` S1).
   * Omitted in Google Sheets mode.
   */
  historyAction?: ReactNode
  /**
   * API-mode `Publish latest` action rendered at the trailing end of `PublicationStatus`
   * on a draft ahead of publication (`3A2`, `roadmap.canPublish`; STY-218 D2). Omitted
   * when up to date (`3A1`), unpublished (`3A4`), read-only, or in Sheets mode.
   */
  publishLatestAction?: ReactNode
  /** Ref for `NotPublishedNotice`'s `Publish roadmap` button (`STY-218` D2 return focus). */
  publishRoadmapButton?: RefObject<HTMLButtonElement | null> | undefined
  /**
   * More's "Assigned leads", for a member who may manage the roadmap's leads (STY-168
   * D9); none for anyone else. It brings More, even to a member who may neither change
   * nor publish the roadmap.
   */
  assignedLeads?: AssignedLeadsEntry | undefined
  /** A read of the page's roadmap data is in flight. */
  fetching: boolean
  onRefresh: () => void
  /** More's "Edit product details" was chosen, with More, where focus returns. */
  onEditRoadmap: (from: HTMLElement | null) => void
  addItemButton: RefObject<HTMLButtonElement | null>
  /** The roadmap's items are read, so one can be added. */
  canAddItem: boolean
  onAddItem: () => void
  /**
   * The placement navigation, while the page has placements to jump to (STY-053): while
   * the items show under their headings, so the view can be switched too.
   */
  navigation?: PlacementNavigation | undefined
  /**
   * The view the items show in, and the choice of the other: narrower than a tablet the
   * switch's one button (STY-067 S2); from a tablet's width, once stuck and while there
   * is `navigation`, More's View group, as the page's switch beside the first section's
   * heading has scrolled away.
   */
  itemsView: ItemsView
  onChooseView: (view: ItemsView) => void
}

/**
 * Where each part of the block sits, by layout: `stuck`, slimmed at the top of the
 * screen; `tablet`, in the page from 768px; `narrow`, in the page below that, where the
 * controls' wrapper gives way so each control takes a cell of the block's grid, More
 * beside the title and the rest under the details.
 */
const LAYOUT_CLASSES = {
  stuck: {
    // From a tablet: the title, the controls on its right, then the links across.
    block:
      "grid-cols-1 gap-x-4 gap-y-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center",
    title: "",
    // Out of sight but still reachable (`LEFT_OUT`).
    details: "sr-only",
    controls: "flex min-w-0 items-start gap-3",
    addItem: "",
    more: "",
    jumpTo: "flex-1",
    jumpToAlone: "flex-1",
    links: "border-b-0 md:col-span-2",
  },
  tablet: {
    block: "grid-cols-[minmax(0,1fr)_auto] gap-x-4",
    title: "row-start-1 flex-wrap",
    // Clear of the buttons' shadow and of "Product details"' 44px press target.
    details: "col-span-2 row-start-2 mt-3 flex flex-col gap-3",
    controls: "flex min-w-0 items-start gap-3",
    addItem: "",
    more: "",
    jumpTo: "flex-1",
    jumpToAlone: "flex-1",
    links: "col-span-2 mt-3",
  },
  narrow: {
    block: "grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3",
    title: "col-span-2 row-start-1 flex-wrap",
    details: "col-span-3 row-start-2 mt-1 flex flex-col gap-3",
    controls: "contents",
    addItem: "row-start-3 mt-4",
    more: "col-start-3 row-start-1",
    jumpTo: "col-span-2 col-start-2 row-start-3 mt-4",
    // With no "Add an item" before it, from the row's start (STY-139 S2).
    jumpToAlone: "col-span-3 row-start-3 mt-4",
    links: "",
  },
} as const

type HeaderLayoutMode = keyof typeof LAYOUT_CLASSES

function headerLayoutMode(stuck: boolean, tablet: boolean): HeaderLayoutMode {
  if (stuck) return "stuck"
  return tablet ? "tablet" : "narrow"
}

/**
 * The top of a roadmap's page (STY-065 S1): its title, with a badge when it is out of
 * step with the family or category list (STY-027 S4, S8) and a Changed tag; its
 * actions, "Add an item" (STY-046 S1) and More (STY-052 D6); `details`, one line; the
 * publication status slot under `access` (in Sheets mode, `NotPublishedNotice` with
 * "Publish roadmap" while unpublished, S4; in API mode, Design `3A` — quiet published
 * line, blue unpublished-draft-changes strip or `NotPublishedNotice`, STY-228); then
 * the jump control.
 *
 * From a tablet's width the actions sit at the end of the title's row, where they stay
 * once stuck, and the jump control is the row of placement links, the same at the top
 * and once stuck (S6). The switch between the items' views (STY-067 S1) is not here but
 * beside the first section's heading, and once stuck More holds the choice of view,
 * while the items show under their headings.
 * Narrower, More is "…" at the end of the title's row, and "Add an item", "Jump to"
 * and the switch's one button, "Compact view", share the row under the details, "Jump
 * to" growing to fill it (S7, STY-067 S2).
 *
 * It sticks at the top of the screen once the page has scrolled past it (STY-052 S1,
 * D5), slimmed to the title and the controls (STY-060 S3, S4): narrower than a tablet
 * two rows, the menu button and the title, then the controls, "Jump to" growing to fill
 * the row before "Compact view", and on a phone the title cut after two lines and Add an
 * item and More icons (D2); from a tablet the title with Add an item and More on its
 * right, then the links.
 * Its full title stays its name. Stuck, the details and the notice are visually
 * hidden, never unmounted, so the product details keep their state, and More holds
 * "Publish roadmap" at every width (STY-059 D7). A control among them reached from
 * after it, by Shift+Tab or a screen reader, scrolls the page back, so the block lets
 * go and shows it; tabbed into from before, focus goes on past it (`LEFT_OUT`). Every
 * control keeps its parent as the row sticks and lets go, so focus on it stays
 * (`StickyHeader`), but a read-only member's Refresh and More, which take each other's
 * place and hand focus on (`useFocusHandOff`). The strip starts with the shell's menu
 * button, so the navigation is one press away (STY-054 D8).
 *
 * The controls come before the details in the page's order from a tablet's width, as
 * they are drawn, and after them narrower, where only More is drawn out of that order
 * (STY-065 D8).
 *
 * A member who may not change the roadmap (`roadmap.canEdit`) has no "Add an item" and
 * no "Edit product details", and `access`, under the facts, says who can change it;
 * one who may not publish it (`roadmap.canPublish`) has no "Publish roadmap" or
 * "Unpublish roadmap", and in Google Sheets mode the Not published notice has no action
 * (in API mode it still offers **History** to every member, STY-188 D8, STY-251 S1). With neither,
 * More would hold Refresh alone, so Refresh stands in its place (STY-139 S2, S3, D3),
 * except from a tablet's width once stuck, while the items show under their headings,
 * where More holds the choice of view too, and for a member who may manage the roadmap's
 * leads, where it holds "Assigned leads".
 */
export function RoadmapHeader(props: RoadmapHeaderProps) {
  const { roadmap, title, titleChanged, heading, navigation } = props
  const phone = !useMediaQuery(WIDER_THAN_A_PHONE)
  const tablet = useMediaQuery(TABLET_WIDTH)
  const publication = publicationState(roadmap)
  const publishInNotice = publication?.kind === "not-published"
  const statusAction = publicationStatusAction(publication, props)

  return (
    <StickyHeader>
      {(stuck) => {
        const layoutClasses = LAYOUT_CLASSES[headerLayoutMode(stuck, tablet)]
        const controls = (
          <RoadmapHeaderControls
            key="controls"
            layoutClasses={layoutClasses}
            stuck={stuck}
            phone={phone}
            tablet={tablet}
            header={props}
            publishInNotice={publishInNotice}
          />
        )
        const detailsBlock = (
          <div
            key="details"
            className={layoutClasses.details}
            // Stuck, a control here reached from after it makes the block let go and
            // show it; from before, Tab passes it by.
            {...(stuck ? LEFT_OUT : {})}
          >
            {props.details}
            {props.access}
            <PublicationStatus
              status={publication}
              hasPrivateEdits={props.hasPrivateEdits}
              action={statusAction}
            />
          </div>
        )
        return (
          <div className={cn("grid", layoutClasses.block)}>
            <PinnedRoadmapTitle
              title={title}
              stuck={stuck}
              headingRef={heading}
              focusable
              className={layoutClasses.title}
              after={
                <>
                  <ListMismatchBadges roadmap={roadmap} />
                  {titleChanged && <ChangedTag />}
                </>
              }
            />
            {/* In the order they are drawn, as far as one order can be (D8). React
                puts focus back on a control the change of order moves. */}
            {tablet ? [controls, detailsBlock] : [detailsBlock, controls]}
            {navigation && tablet && (
              <PlacementLinks
                navigation={navigation}
                className={layoutClasses.links}
              />
            )}
          </div>
        )
      }}
    </StickyHeader>
  )
}

/** Wraps up to three present trailing status actions in one wrapping row, or returns a sole action unwrapped. */
function joinSlotActions(
  first?: ReactNode,
  second?: ReactNode,
  third?: ReactNode,
): ReactNode {
  const isPresent = (action: ReactNode) =>
    action !== undefined && action !== null && action !== false
  const present = [first, second, third].filter(isPresent)
  if (present.length === 0) return undefined
  if (present.length === 1) return present[0]
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {first}
      {second}
      {third}
    </div>
  )
}

/** Trailing control(s) for `PublicationStatus` by classified publication state. */
function publicationStatusAction(
  publication: RoadmapPublicationState | undefined,
  {
    roadmap,
    publishedState,
    publishRoadmapButton,
    publicationActions,
    historyAction,
    publishLatestAction,
  }: RoadmapHeaderProps,
): ReactNode {
  if (publication === undefined) return undefined
  if (publication.kind === "not-published") {
    return joinSlotActions(
      historyAction,
      roadmap.canPublish ? (
        <PublishRoadmapButton
          state={publishedState}
          buttonRef={publishRoadmapButton}
        />
      ) : null,
    )
  }
  return joinSlotActions(
    publicationActions,
    historyAction,
    publication.kind === "draft-ahead" ? publishLatestAction : null,
  )
}

/**
 * The action strip of `RoadmapHeader`: "Add an item", "More" (or standalone "Refresh"
 * for a read-only member when More has nothing else to hold, handing focus across the
 * swap via `useFocusHandOff`), and below a tablet's width the "Jump to" and view-switch
 * controls. Stays mounted under one key across stuck and breakpoint transitions so
 * focused controls keep focus (`StickyHeader`, STY-065 D8).
 */
function RoadmapHeaderControls({
  header,
  layoutClasses,
  stuck,
  phone,
  tablet,
  publishInNotice,
}: {
  header: RoadmapHeaderProps
  layoutClasses: (typeof LAYOUT_CLASSES)[HeaderLayoutMode]
  stuck: boolean
  phone: boolean
  tablet: boolean
  publishInNotice: boolean
}) {
  const { canEdit, canPublish } = header.roadmap
  const {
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
  } = header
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
      // At the top the Not published notice owns Publish instead (STY-059 D7).
      publishedState={
        canPublish && (stuck || !publishInNotice) ? publishedState : null
      }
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
