import {
  ChevronDownIcon,
  HistoryIcon,
  PencilIcon,
  RefreshCwIcon,
  UsersIcon,
} from "lucide-react"
import { type ReactElement, type RefObject, useRef } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useSessionAction } from "@/features/auth/session-action"
import { useMenuChoice } from "@/lib/use-menu-choice"
import { cn } from "@/lib/utils"

import { useEditingHold } from "../editing/editing-hold-context"
import {
  publishedStateAction,
  type PublishedStateTrigger,
} from "../editing/published-state-action"
import { PublishedStateIcon } from "../editing/published-state-icon"
import { ITEMS_VIEWS, type ItemsView } from "../hooks/use-items-view"
import { ViewIcon } from "./items-view-switch"

/**
 * Manage's "Assigned leads", with how many once read, which opens the roadmap's leads, with
 * Manage, where focus returns (STY-180, STY-168 D4, D9).
 */
export interface AssignedLeadsEntry {
  count: number | undefined
  onShow: (from: HTMLElement | null) => void
}

/** Opens the roadmap's history, from the header's own button for it or from Manage. */
export interface RoadmapHistoryOpener {
  /** What opens it, where focus returns. */
  ref: RefObject<HTMLButtonElement | null>
  /** The same on either, so the panel finds the one that took the other's place. */
  id?: string
  onOpenHistory: (from: HTMLElement | null) => void
}

export interface RoadmapManageMenuProps {
  /** A read is in flight: Refresh is busy, and Manage spins. */
  fetching: boolean
  onRefresh: () => void
  /**
   * "Edit product details" was chosen, with Manage, where focus returns; none for a member
   * who may not change the roadmap, whose Manage leaves it out (STY-139 S2).
   */
  onEdit?: ((from: HTMLElement | null) => void) | undefined
  /**
   * "History", when Manage offers it: narrower than a tablet, where the header has no button
   * of its own for it (STY-316 S13).
   */
  history?: RoadmapHistoryOpener | undefined
  /** Publishing or unpublishing the roadmap, when Manage offers it. */
  publishedState: PublishedStateTrigger | null
  reviewDraftMenuLink?: ReactElement | undefined
  /**
   * The view the items show in and the choice of the other, when Manage offers it: from a
   * tablet's width once the header has stuck, where the switch beside the first
   * section's heading has scrolled away.
   */
  viewChoice?:
    { current: ItemsView; onChoose: (view: ItemsView) => void } | undefined
  /** "Assigned leads", when Manage offers it. */
  assignedLeads?: AssignedLeadsEntry | undefined
  /** The open menu, which is drawn outside what holds its button. */
  popupRef?: RefObject<HTMLDivElement | null> | undefined
}

/**
 * "Manage", in a roadmap's header, for a member who may change something about the
 * roadmap (STY-306); it always shows the word. It holds "Edit product details", which
 * opens the roadmap dialog (STY-065 S5), History where the header has no button for it
 * (STY-316 S13), Refresh, which reads the page's roadmap data
 * again, and "Unpublish roadmap", or "Review draft" ("Publish roadmap" in Sheets) once
 * stuck (STY-052 D6, STY-059 D7), "Assigned leads" for a member who may manage them
 * (STY-180), and, where it is given `viewChoice`, the View group's Cards and Compact,
 * the view in use checked. A member who may not change the roadmap, or not publish it,
 * is offered neither (STY-139 S2). An item's action waits for the menu to close, so
 * focus is back on Manage, where what it opens returns it.
 * After the session has expired Refresh and the publishing items ask to reconnect
 * first, then carry on (STY-057).
 */
export function RoadmapManageMenu({
  fetching,
  onRefresh,
  onEdit,
  history,
  publishedState,
  reviewDraftMenuLink,
  viewChoice,
  assignedLeads,
  popupRef,
}: RoadmapManageMenuProps) {
  const { t } = useTranslation()
  const { held: editingHeld } = useEditingHold()
  const ownTriggerRef = useRef<HTMLButtonElement>(null)
  const triggerRef = history?.ref ?? ownTriggerRef
  const refresh = useSessionAction(onRefresh)
  const askPublishedState = useSessionAction(() => {
    publishedState?.ask(triggerRef.current)
  })
  const actions = {
    // It writes nothing, so it never asks to reconnect.
    edit: (from: HTMLElement | null) => {
      onEdit?.(from)
    },
    history: (from: HTMLElement | null) => {
      history?.onOpenHistory(from)
    },
    refresh,
    publishedState: askPublishedState,
    // It opens a panel, whose own changes ask to reconnect.
    assignedLeads: (from: HTMLElement | null) => {
      assignedLeads?.onShow(from)
    },
    cards: () => {
      viewChoice?.onChoose("cards")
    },
    compact: () => {
      viewChoice?.onChoose("compact")
    },
  }
  const { choose, onOpenChangeComplete } = useMenuChoice(
    (chosen: keyof typeof actions) => {
      actions[chosen](triggerRef.current)
    },
  )

  return (
    <DropdownMenu onOpenChangeComplete={onOpenChangeComplete}>
      <DropdownMenuTrigger
        ref={triggerRef}
        id={history?.id}
        aria-busy={fetching}
        render={<Button variant="secondary" phone="compact" />}
      >
        {t("roadmaps.manage")}
        {/* It spins in the chevron's place, so a read never widens the button. */}
        {fetching ? (
          <RefreshCwIcon
            data-icon="inline-end"
            aria-hidden="true"
            className="animate-spin"
          />
        ) : (
          <ChevronDownIcon data-icon="inline-end" aria-hidden="true" />
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent ref={popupRef} align="end" className="w-auto">
        {onEdit && (
          <DropdownMenuItem
            disabled={editingHeld}
            onClick={() => {
              choose("edit")
            }}
          >
            <PencilIcon aria-hidden="true" />
            {t("roadmaps.editDetails")}
          </DropdownMenuItem>
        )}
        {history && (
          <DropdownMenuItem
            onClick={() => {
              choose("history")
            }}
          >
            <HistoryIcon aria-hidden="true" />
            {t("roadmaps.snapshots.history.trigger")}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          disabled={fetching}
          onClick={() => {
            choose("refresh")
          }}
        >
          <RefreshCwIcon
            aria-hidden="true"
            className={cn(fetching && "animate-spin")}
          />
          {t("roadmaps.refresh")}
        </DropdownMenuItem>
        {assignedLeads && (
          <DropdownMenuItem
            onClick={() => {
              choose("assignedLeads")
            }}
          >
            <UsersIcon aria-hidden="true" />
            {assignedLeads.count === undefined
              ? t("roadmaps.assignedLeads.menu")
              : t("roadmaps.assignedLeads.menuCount", {
                  total: assignedLeads.count,
                })}
          </DropdownMenuItem>
        )}
        {reviewDraftMenuLink && (
          <DropdownMenuItem render={reviewDraftMenuLink}>
            {t("roadmaps.draftStatus.reviewDraft")}
          </DropdownMenuItem>
        )}
        {publishedState && (
          <PublishedStateItem
            state={publishedState}
            onChoose={() => {
              choose("publishedState")
            }}
          />
        )}
        {viewChoice && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>{t("roadmaps.view.label")}</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={viewChoice.current}>
                {ITEMS_VIEWS.map((each) => (
                  <DropdownMenuRadioItem
                    key={each}
                    value={each}
                    closeOnClick
                    onClick={() => {
                      choose(each)
                    }}
                  >
                    <ViewIcon view={each} aria-hidden="true" />
                    {t(`roadmaps.view.${each}`)}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** "Unpublish roadmap" or "Publish roadmap", unavailable while it can't be chosen. */
function PublishedStateItem({
  state,
  onChoose,
}: {
  state: PublishedStateTrigger
  onChoose: () => void
}) {
  const { t } = useTranslation()
  const verb = publishedStateAction(state)
  return (
    <DropdownMenuItem disabled={!state.available} onClick={onChoose}>
      <PublishedStateIcon action={verb} aria-hidden="true" />
      {t(`roadmaps.publishRoadmap.action.${verb}`)}
    </DropdownMenuItem>
  )
}
