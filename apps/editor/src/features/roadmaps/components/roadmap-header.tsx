import { type ReactElement, type ReactNode, type RefObject, useId } from "react"

import { LEFT_OUT } from "@/components/layout/left-out"
import { StickyHeader } from "@/components/layout/sticky-header"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import { publicationState, type Roadmap } from "@/domain/roadmap/roadmap"
import {
  TABLET_WIDTH,
  useMediaQuery,
  WIDER_THAN_A_PHONE,
} from "@/lib/use-media-query"
import { cn } from "@/lib/utils"

import { ChangedTag } from "../editing/edit-controls"
import type { PublishedStateTrigger } from "../editing/published-state-action"
import { PublishRoadmapButton } from "../editing/published-state-dialog"
import { useFocusHandOff } from "../hooks/use-focus-hand-off"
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
import {
  type AssignedLeadsEntry,
  type RoadmapHistoryOpener,
  RoadmapManageMenu,
} from "./roadmap-manage-menu"
import { SnapshotsButton } from "./snapshots-button"

export interface RoadmapHeaderProps {
  /** The roadmap as read, with what the member may do with it (STY-139). */
  roadmap: Roadmap
  /** The title as shown, pending edits applied. */
  title: LocalisedText
  /** The title has a pending edit. */
  titleChanged: boolean
  /** The heading, where focus can be sent. */
  heading: RefObject<HTMLHeadingElement | null>
  publishedState: PublishedStateTrigger | null
  /** The line under the title: the roadmap's facts and its product details. */
  details: ReactNode
  /** Under the facts, who may edit the roadmap, or why the member may not (STY-180). */
  access: ReactNode
  /**
   * True when the signed-in editor currently has private edits overlaid on the roadmap
   * page in API mode (`STY-249` D3). Passed to `PublicationStatus` for `"draft-ahead"`.
   */
  hasPrivateEdits?: boolean | undefined
  publicationActions?: ReactNode
  reviewDraftMenuLink?: ReactElement | undefined
  /** Opens the roadmap's history; none in Google Sheets mode. */
  history?: RoadmapHistoryOpener | undefined
  /**
   * Manage's "Assigned leads", for a member who may manage the roadmap's leads (STY-168
   * D9); none for anyone else. It brings Manage, even to a member who may neither change
   * nor publish the roadmap (STY-306 D4).
   */
  assignedLeads?: AssignedLeadsEntry | undefined
  /** A read of the page's roadmap data is in flight. */
  fetching: boolean
  onRefresh: () => void
  /** Manage's "Edit product details" was chosen, with Manage, where focus returns. */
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
   * is `navigation`, Manage's View group, or the switch itself for a member with no
   * Manage, as the page's switch beside the first section's heading has scrolled away.
   */
  itemsView: ItemsView
  onChooseView: (view: ItemsView) => void
  /** What holds the page's own switch, beside the first section's heading. */
  pageViewSwitch: RefObject<HTMLElement | null>
}

/**
 * Where each part of the block sits, by layout: `stuck`, slimmed at the top of the
 * screen; `tablet`, in the page from 768px; `narrow`, in the page below that, where the
 * controls' wrapper gives way so each control takes a place in the block, Manage, or
 * History and Refresh, beside the title and the rest under the details. A part whose basis
 * leaves no room for its neighbour sends it to a line of its own, so no row passes the
 * screen's edge, down to 320px.
 */
const LAYOUT_CLASSES = {
  stuck: {
    // From a tablet: the title, the controls on its right, then the links across.
    block: "relative flex flex-wrap items-center gap-x-4 gap-y-3",
    title: "basis-full md:flex-[1_1_7rem]",
    // Out of sight but still reachable (`LEFT_OUT`).
    details: "sr-only",
    controls: "flex min-w-0 items-start gap-2 max-md:basis-full sm:gap-3",
    // On a phone an icon ends the title's row, as the row below has no room for it beside
    // Manage or Refresh and "Jump to".
    addItem: "max-sm:absolute max-sm:top-0 max-sm:right-0",
    tools: "",
    history: "max-md:absolute max-md:top-0 max-md:right-0",
    jumpTo: "flex-1",
    links: "basis-full border-b-0",
  },
  tablet: {
    block: "grid grid-cols-[minmax(0,1fr)_auto] gap-x-4",
    title: "row-start-1 flex-wrap",
    // Clear of the buttons' shadow and of "Product details"' 44px press target.
    details: "col-span-2 row-start-2 mt-3 flex flex-col gap-3",
    controls: "flex min-w-0 items-start gap-3",
    addItem: "",
    tools: "",
    history: "",
    jumpTo: "flex-1",
    links: "col-span-2 mt-3",
  },
  narrow: {
    block: "flex flex-wrap gap-2 sm:gap-x-3",
    title: "flex-[1_1_9rem] flex-wrap",
    details: "order-2 flex min-w-0 basis-full flex-col gap-3",
    controls: "contents",
    addItem: "order-3 mt-2",
    tools: "order-1",
    history: "",
    jumpTo: "order-4 mt-2 flex-[1_1_9rem]",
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
 * actions, "Add an item" (STY-046 S1) and Manage (STY-052 D6, STY-306); `details`, one
 * line; the publication status slot under `access` (in Sheets mode, `NotPublishedNotice`
 * with "Publish roadmap" while unpublished, S4; in API mode, Design `3A` — quiet
 * published line, blue unpublished-draft-changes strip or `NotPublishedNotice`,
 * STY-228); then the jump control.
 *
 * From a tablet's width the actions sit at the end of the title's row, where they stay
 * once stuck, and the jump control is the row of placement links, the same at the top
 * and once stuck (S6). The switch between the items' views (STY-067 S1) is not here but
 * beside the first section's heading, and once stuck Manage holds the choice of view,
 * while the items show under their headings.
 * Narrower, Manage is at the end of the title's row, and "Add an item", "Jump to" and
 * the switch's one button, "Compact view", share the row under the details, "Jump to"
 * growing to fill it (S7, STY-067 S2). Where a row has no room for them all, as at
 * 320px, the last of it takes a row of its own (STY-306 S1).
 *
 * It sticks at the top of the screen once the page has scrolled past it (STY-052 S1,
 * D5), slimmed to the title and the controls (STY-060 S3, S4): narrower than a tablet
 * it has two rows. On a phone Add an item sits beside the title and menu button, so "Jump
 * to" can fill the space between Manage and "Compact view" in the controls below (STY-306
 * S1). On a phone the title has two lines and Add an item is an
 * icon (D2). From a tablet the tools sit to the right of the title, with the links
 * underneath.
 * Its full title stays its name. Stuck, the details and the notice are visually
 * hidden, never unmounted, so the product details keep their state, and Manage holds
 * "Review draft" ("Publish roadmap" in Sheets) at every width (STY-059 D7).
 * A control among them reached from after it, by Shift+Tab or a screen reader,
 * scrolls the page back to show it. Tabbing from before skips it (`LEFT_OUT`). Every
 * control keeps its parent as the row sticks and lets go, so focus on it stays
 * (`StickyHeader`). The strip starts with the shell's menu
 * button, so the navigation is one press away (STY-054 D8).
 *
 * The controls come before the details in the page's order from a tablet's width, as
 * they are drawn, and after them narrower, where Manage, or History, is drawn
 * out of that order (STY-065 D8).
 *
 * A member who may not change the roadmap (`roadmap.canEdit`) has no "Add an item" and
 * no "Edit product details", and `access`, under the facts, says who can change it;
 * one who may not publish it (`roadmap.canPublish`) has no "Publish roadmap" or
 * "Unpublish roadmap", and the Not published notice has no action. In API mode
 * History sits with the tools for every member (STY-294), or narrower than a tablet in
 * Manage, and beside the title for a member with no Manage (STY-316 S13). A member with
 * neither permission, who may not manage the roadmap's leads either, has nothing to
 * manage, so Refresh stands in Manage's place (STY-139 S2, S3), with the switch between
 * the items' views beside it where Manage would hold the choice (STY-306 S2).
 */
export function RoadmapHeader(props: RoadmapHeaderProps) {
  const { roadmap, title, titleChanged, heading, navigation } = props
  const phone = !useMediaQuery(WIDER_THAN_A_PHONE)
  const tablet = useMediaQuery(TABLET_WIDTH)
  const manages =
    roadmap.canEdit || roadmap.canPublish || props.assignedLeads !== undefined
  const historyId = useId()
  const history = props.history && { ...props.history, id: historyId }
  // Narrower than a tablet Manage holds it, for a member who has Manage (STY-316 S13).
  const historyButton = tablet || !manages ? history : undefined
  const publication = publicationState(roadmap)
  const publishInNotice = publication?.kind === "not-published"
  const statusAction =
    publishInNotice && props.publishedState
      ? roadmap.canPublish && (
          <PublishRoadmapButton state={props.publishedState} />
        )
      : props.publicationActions

  return (
    <StickyHeader>
      {(stuck) => {
        const layoutClasses = LAYOUT_CLASSES[headerLayoutMode(stuck, tablet)]
        const controls = (
          <RoadmapHeaderControls
            key="controls"
            layoutClasses={layoutClasses}
            stuck={stuck}
            compactAdd={stuck && phone}
            tablet={tablet}
            header={props}
            manages={manages}
            historyButton={historyButton}
            historyInManage={historyButton ? undefined : history}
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
              canPublish={roadmap.canPublish}
              action={statusAction}
            />
          </div>
        )
        return (
          <div className={layoutClasses.block}>
            <PinnedRoadmapTitle
              title={title}
              stuck={stuck}
              headingRef={heading}
              focusable
              className={cn(
                layoutClasses.title,
                // On narrow sticky headers this row has one icon button, leaving Jump to
                // its width: History, where Manage doesn't hold it, or on a phone Add an
                // item. Reserve it and the gap beside it.
                stuck && historyButton && "max-md:pr-13",
                stuck && roadmap.canEdit && "max-sm:pr-13",
              )}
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

/**
 * The action strip of `RoadmapHeader` holds "Add an item" and, where Manage doesn't hold it,
 * History (once stuck, drawn beside the title: "Add an item" on a phone, History below a
 * tablet's width), Manage
 * (or Refresh, with the switch between the items' views where Manage would hold it, for
 * a member with nothing to manage), and below a tablet's width the "Jump to" and
 * view-switch controls. Stays mounted under one key across stuck and breakpoint
 * transitions so focused controls keep focus
 * (`StickyHeader`, STY-065 D8). Focus on one that goes as the member's access changes
 * or the page narrows moves to Manage or Refresh, and on a view as the header lets go, to
 * the same view in the page's switch (`useFocusHandOff`, STY-306 S2, S3).
 */
function RoadmapHeaderControls({
  header,
  manages,
  historyButton,
  historyInManage,
  layoutClasses,
  stuck,
  compactAdd,
  tablet,
  publishInNotice,
}: {
  header: RoadmapHeaderProps
  /** The member has something to manage, so has Manage. */
  manages: boolean
  /** The header's own History button, where Manage doesn't hold it. */
  historyButton: RoadmapHistoryOpener | undefined
  historyInManage: RoadmapHistoryOpener | undefined
  layoutClasses: (typeof LAYOUT_CLASSES)[HeaderLayoutMode]
  stuck: boolean
  compactAdd: boolean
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
  // As the header lets go, focus on its switch goes to the page's, back in view.
  const { takerRef, menuRef, holderRef } = useFocusHandOff(
    stuck ? undefined : header.pageViewSwitch,
  )
  // From a tablet's width, once stuck, the choice of view is here while the items show
  // under their headings: the page's switch is beside the first.
  const offersView = stuck && tablet && navigation !== undefined

  return (
    <div className={layoutClasses.controls}>
      {canEdit && (
        <span ref={holderRef} className="contents">
          <AddItemButton
            ref={addItemButton}
            compact={compactAdd}
            disabled={!canAddItem}
            onAdd={onAddItem}
            className={layoutClasses.addItem}
          />
        </span>
      )}
      <div
        className={cn("flex items-start gap-2 sm:gap-3", layoutClasses.tools)}
      >
        {historyButton && (
          <div ref={holderRef} className={layoutClasses.history}>
            <SnapshotsButton
              {...historyButton}
              size={tablet ? "default" : "icon"}
            />
          </div>
        )}
        <span ref={takerRef} className="contents">
          <span
            key={manages ? "manage" : "refresh"}
            ref={holderRef}
            className="contents"
          >
            {manages ? (
              <RoadmapManageMenu
                fetching={fetching}
                onRefresh={onRefresh}
                onEdit={canEdit ? onEditRoadmap : undefined}
                history={historyInManage}
                reviewDraftMenuLink={
                  stuck ? header.reviewDraftMenuLink : undefined
                }
                // At the top the Not published notice owns Publish instead (STY-059 D7).
                publishedState={
                  canPublish && (stuck || !publishInNotice)
                    ? publishedState
                    : null
                }
                viewChoice={
                  offersView
                    ? { current: itemsView, onChoose: onChooseView }
                    : undefined
                }
                assignedLeads={assignedLeads}
                popupRef={menuRef}
              />
            ) : (
              <RefreshButton fetching={fetching} onRefresh={onRefresh} />
            )}
          </span>
        </span>
        {!manages && offersView && (
          <span ref={holderRef} className="contents">
            <ItemsViewSwitch
              view={itemsView}
              onChoose={onChooseView}
              single={false}
            />
          </span>
        )}
      </div>
      {!tablet && (
        // "Jump to" fills the room up to "Compact view", at the row's end.
        <div
          className={cn(
            "flex min-w-0 justify-end gap-2 sm:gap-3",
            layoutClasses.jumpTo,
          )}
        >
          {navigation && <JumpToMenu navigation={navigation} />}
          <ItemsViewSwitch view={itemsView} onChoose={onChooseView} single />
        </div>
      )}
    </div>
  )
}
