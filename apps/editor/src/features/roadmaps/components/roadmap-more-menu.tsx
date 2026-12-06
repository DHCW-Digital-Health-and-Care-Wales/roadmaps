import {
  ChevronDownIcon,
  EllipsisIcon,
  LayoutGridIcon,
  ListIcon,
  PencilIcon,
  type LucideIcon,
  RefreshCwIcon,
} from "lucide-react"
import { useRef } from "react"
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

import { publishedStateAction } from "../editing/published-state-action"
import { PublishedStateIcon } from "../editing/published-state-icon"
import type { PublishedState } from "../editing/use-published-state"
import type { ItemsView } from "../hooks/use-items-view"

/** The views More offers, in the switch's order, each with the switch's icon. */
const VIEWS = [
  ["cards", LayoutGridIcon],
  ["compact", ListIcon],
] as const satisfies readonly (readonly [ItemsView, LucideIcon])[]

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
  publishedState: PublishedState | null
  /**
   * The view the items show in and the choice of the other, when More offers it: from a
   * tablet's width once the header has stuck, where the switch beside the first
   * section's heading has scrolled away.
   */
  view?: { current: ItemsView; onChoose: (view: ItemsView) => void } | undefined
  /**
   * An ellipsis and its chevron, still named "More", as in a phone's stuck header
   * (STY-060 D2, D5).
   */
  compact?: boolean
  className?: string | undefined
}

/**
 * "More", in a roadmap's header: "Edit product details", which opens the roadmap
 * dialog (STY-065 S5), Refresh, which reads the page's roadmap data again, and
 * "Unpublish roadmap", or "Publish roadmap" once the header has stuck (STY-052 D6,
 * STY-059 D7), and, where it is given `view`, the View group's Cards and Compact, the
 * view in use checked; shown as "…" where `compact`. A member who may not change the roadmap,
 * or not publish it, is offered neither (STY-139 S2). An item's action waits for the
 * menu to close, so focus is back on More, where what it opens returns it. After the
 * session has expired Refresh and the publishing items ask to reconnect first, then
 * carry on (STY-057).
 */
export function RoadmapMoreMenu({
  fetching,
  onRefresh,
  onEdit,
  publishedState,
  view,
  compact = false,
  className,
}: RoadmapMoreMenuProps) {
  const { t } = useTranslation()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const refresh = useSessionAction(onRefresh)
  const askPublishedState = useSessionAction(() => {
    publishedState?.ask()
  })
  const actions = {
    // It writes nothing, so it never asks to reconnect.
    edit: (from: HTMLElement | null) => {
      onEdit?.(from)
    },
    refresh,
    publishedState: askPublishedState,
    cards: () => {
      view?.onChoose("cards")
    },
    compact: () => {
      view?.onChoose("compact")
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
            className={cn(compact && "gap-1", className)}
          />
        }
      >
        {fetching ? (
          <RefreshCwIcon
            data-icon="inline-start"
            aria-hidden="true"
            className="animate-spin"
          />
        ) : (
          compact && (
            <EllipsisIcon data-icon="inline-start" aria-hidden="true" />
          )
        )}
        <span className={cn(compact && "sr-only")}>{t("roadmaps.more")}</span>
        <ChevronDownIcon data-icon="inline-end" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto">
        {onEdit && (
          <DropdownMenuItem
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
        {publishedState && (
          <PublishedStateItem
            state={publishedState}
            onChoose={() => {
              choose("publishedState")
            }}
          />
        )}
        {view && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>{t("roadmaps.view.label")}</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={view.current}>
                {VIEWS.map(([each, Icon]) => (
                  <DropdownMenuRadioItem
                    key={each}
                    value={each}
                    closeOnClick
                    onClick={() => {
                      choose(each)
                    }}
                  >
                    <Icon aria-hidden="true" />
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
  state: PublishedState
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
