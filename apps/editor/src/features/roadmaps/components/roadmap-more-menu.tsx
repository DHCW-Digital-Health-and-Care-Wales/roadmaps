import {
  ChevronDownIcon,
  EllipsisIcon,
  PencilIcon,
  RefreshCwIcon,
  UsersIcon,
} from "lucide-react"
import { type ReactElement, useRef } from "react"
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
 * More's "Assigned leads", with how many once read, which opens the roadmap's leads, with
 * More, where focus returns (STY-180, STY-168 D4, D9).
 */
export interface AssignedLeadsEntry {
  count: number | undefined
  onShow: (from: HTMLElement | null) => void
}

export interface RoadmapMoreMenuProps {
  /** A read is in flight: Refresh is busy, and More spins. */
  fetching: boolean
  onRefresh: () => void
  /**
   * "Edit product details" was chosen, with More, where focus returns; none for a member
   * who may not change the roadmap, whose More leaves it out (STY-139 S2).
   */
  onEdit?: ((from: HTMLElement | null) => void) | undefined
  /** Publishing or unpublishing the roadmap, when More offers it. */
  publishedState: PublishedStateTrigger | null
  reviewDraftMenuLink?: ReactElement | undefined
  /**
   * The view the items show in and the choice of the other, when More offers it: from a
   * tablet's width once the header has stuck, where the switch beside the first
   * section's heading has scrolled away.
   */
  viewChoice?:
    { current: ItemsView; onChoose: (view: ItemsView) => void } | undefined
  /** "Assigned leads", when More offers it. */
  assignedLeads?: AssignedLeadsEntry | undefined
  /**
   * An ellipsis alone, still named "More", as in a phone's header and stuck strip
   * (STY-060 D2, D5; CHO-110).
   */
  compact?: boolean
  className?: string | undefined
}

/**
 * "More", in a roadmap's header: "Edit product details", which opens the roadmap
 * dialog (STY-065 S5), Refresh, which reads the page's roadmap data again, and
 * "Unpublish roadmap", or "Review draft" ("Publish roadmap" in Sheets) once stuck (STY-052 D6,
 * STY-059 D7), "Assigned leads" for a member who may manage them (STY-180), and, where
 * it is given `viewChoice`, the View group's Cards and Compact, the view in use checked;
 * shown as "…" where `compact`. A member who may not change the
 * roadmap, or not publish it, is offered neither (STY-139 S2). An item's action waits
 * for the menu to close, so focus is back on More, where what it opens returns it.
 * After the session has expired Refresh and the publishing items ask to reconnect
 * first, then carry on (STY-057).
 */
export function RoadmapMoreMenu({
  fetching,
  onRefresh,
  onEdit,
  publishedState,
  reviewDraftMenuLink,
  viewChoice,
  assignedLeads,
  compact = false,
  className,
}: RoadmapMoreMenuProps) {
  const { t } = useTranslation()
  const { held: editingHeld } = useEditingHold()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const refresh = useSessionAction(onRefresh)
  const askPublishedState = useSessionAction(() => {
    publishedState?.ask(triggerRef.current)
  })
  const actions = {
    // It writes nothing, so it never asks to reconnect.
    edit: (from: HTMLElement | null) => {
      onEdit?.(from)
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
        aria-busy={fetching}
        render={
          <Button
            variant="secondary"
            size={compact ? "icon" : "default"}
            className={className}
          />
        }
      >
        {fetching ? (
          <RefreshCwIcon
            data-icon={compact ? undefined : "inline-start"}
            aria-hidden="true"
            className="animate-spin"
          />
        ) : (
          compact && <EllipsisIcon aria-hidden="true" />
        )}
        <span className={cn(compact && "sr-only")}>{t("roadmaps.more")}</span>
        {!compact && (
          <ChevronDownIcon data-icon="inline-end" aria-hidden="true" />
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto">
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
