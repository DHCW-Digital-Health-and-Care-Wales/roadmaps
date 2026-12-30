import {
  ChevronDownIcon,
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
  SlidersHorizontalIcon,
} from "lucide-react"
import { type Ref, useLayoutEffect, useRef } from "react"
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
import type { VersionChange } from "@/domain/roadmap/compare-versions"
import { type MenuChoice, useMenuChoice } from "@/lib/use-menu-choice"
import { cn } from "@/lib/utils"

import { FrameBand } from "../components/frame-band"
import {
  PAPER_BLEED_CLASSES,
  PAPER_MARGIN_CLASSES,
} from "../components/paper-parts"
import { useReadingBarPlace } from "../components/reading-bar-place"
import type { ReviewTabs } from "../components/review-tabs"
import { SegmentedSwitch } from "../components/segmented-switch"
import { ChangeSteps, WidestChangeSteps } from "./change-steps"
import type { ChangeJump } from "./use-change-jump"
import { COMPARISON_VIEWS, type ComparisonView } from "./use-comparison-view"
import { useReadingBarRoom } from "./use-reading-bar-room"
import type { SamePanels } from "./use-same-panels"

interface ShownProps {
  view: ComparisonView
  onChooseView: (view: ComparisonView) => void
  /** What is the same, to be shown or hidden; `null` where nothing is. */
  same: Pick<SamePanels, "allOpen" | "toggleAll"> | null
}

export interface ReadingBarProps extends ShownProps {
  changes: readonly VersionChange[]
  jump: ChangeJump
}

/**
 * The controls for reading a comparison's changes, on one row: how they are shown, whether
 * what is the same shows, and the steps from one to the next. Where the full bar doesn't
 * fit, on a phone or beside a wide navigation, **View** holds the first two (STY-307 S3,
 * S4), as it does wherever the paper's strip can't hold a review's tabs, whose pages it
 * then offers too while it is pinned (STY-308 S5). Focus on them goes with them from one
 * form to the other.
 */
export function ReadingBar({ changes, jump, ...shown }: ReadingBarProps) {
  const { band, mayBeFull, tabs, offersPages } = useReadingBarPlace()
  const { sizeRef, full: fits } = useReadingBarRoom({
    hasSame: shown.same !== null,
    total: changes.length,
  })
  const full = fits && mayBeFull
  const inUseRef = useRef<HTMLButtonElement>(null)
  const focusedRef = useRef(false)
  const menu = useMenuChoice((chosen: ViewChoice) => {
    if (chosen === "same") shown.same?.toggleAll()
    else if (chosen === "draft" || chosen === "baseline") tabs?.onChoose(chosen)
    else shown.onChooseView(chosen)
  })
  useLayoutEffect(() => {
    // The menu went before it had closed, and what was chosen there still counts.
    if (full && menu.pending) {
      menu.onOpenChangeComplete(false)
      return
    }
    if (focusedRef.current && document.activeElement === document.body) {
      inUseRef.current?.focus({ preventScroll: true })
    }
  })
  useLayoutEffect(
    () => () => {
      // Hidden behind a page chosen from the menu, it loses focus without a word.
      focusedRef.current = false
    },
    [],
  )
  return (
    <FrameBand
      slot="reading-bar"
      band={band}
      shadow
      // Out to the paper's edges, and nearer the briefing than the changes.
      className={cn(PAPER_BLEED_CLASSES, "-mt-3")}
    >
      <div
        className={cn(
          PAPER_MARGIN_CLASSES,
          "border-b border-border bg-card py-2.5 text-card-foreground",
        )}
      >
        <div className="@container relative">
          <div
            className={cn(
              "flex items-center",
              // Wrapped only in text too large for one row to hold.
              full ? "gap-x-4" : "flex-wrap gap-x-3 gap-y-2",
            )}
          >
            <div
              className="flex shrink-0 items-center gap-x-4 self-stretch"
              // The menu's own focus counts, as React hears it from there too.
              onFocus={() => {
                focusedRef.current = true
              }}
              // React says nothing of what it removes, and a window that loses focus gives
              // it back to what had it.
              onBlur={({ target }) => {
                if (document.activeElement !== target)
                  focusedRef.current = false
              }}
            >
              {full ? (
                <>
                  <ViewSwitch {...shown} inUseRef={inUseRef} />
                  {shown.same && (
                    <SameToggle
                      allOpen={shown.same.allOpen}
                      onToggle={shown.same.toggleAll}
                    />
                  )}
                </>
              ) : (
                <ViewMenu
                  view={shown.view}
                  same={shown.same}
                  pages={offersPages ? tabs : undefined}
                  menu={menu}
                  triggerRef={inUseRef}
                />
              )}
            </div>
            <ChangeSteps changes={changes} jump={jump} named={full} />
          </div>
          {/* The full bar at its widest, unseen, so that its form never turns on the count. */}
          <div
            ref={sizeRef}
            aria-hidden="true"
            className="invisible absolute inset-x-0 h-0 overflow-hidden"
          >
            <div className="flex w-max items-center gap-x-4">
              <ViewSwitch {...shown} />
              {shown.same && (
                // The wider of its two names, so that a press never folds the bar.
                <div className="grid *:col-start-1 *:row-start-1">
                  <SameToggle allOpen />
                  <SameToggle allOpen={false} />
                </div>
              )}
              <WidestChangeSteps total={changes.length} />
            </div>
          </div>
        </div>
      </div>
    </FrameBand>
  )
}

function ViewSwitch({
  view,
  onChooseView,
  inUseRef,
}: Pick<ShownProps, "view" | "onChooseView"> & {
  inUseRef?: Ref<HTMLButtonElement>
}) {
  const { t } = useTranslation()
  const choice = (value: ComparisonView) => ({
    value,
    label: t(`roadmaps.comparison.view.${value}`),
    ...(value === view && inUseRef && { ref: inUseRef }),
  })
  const [first, second] = COMPARISON_VIEWS
  return (
    <SegmentedSwitch
      label={t("roadmaps.comparison.view.label")}
      choices={[choice(first), choice(second)]}
      value={view}
      onChoose={onChooseView}
      size="sm"
      className="shrink-0"
    />
  )
}

/** Opens every panel of what is the same, or closes them all (STY-278 S5). */
function SameToggle({
  allOpen,
  onToggle,
}: {
  allOpen: boolean
  onToggle?: () => void
}) {
  return (
    <Button variant="secondary" size="sm" onClick={onToggle}>
      <SameWords allOpen={allOpen} />
    </Button>
  )
}

function SameWords({ allOpen }: { allOpen: boolean }) {
  const { t } = useTranslation()
  const Icon = allOpen ? ChevronsDownUpIcon : ChevronsUpDownIcon
  return (
    <>
      <Icon data-icon="inline-start" aria-hidden="true" />
      {t(
        allOpen
          ? "roadmaps.comparison.hideSame"
          : "roadmaps.comparison.showSame",
      )}
    </>
  )
}

/** The pages the menu offers: the reader is on the other, **Changes**. */
const FULL_VERSIONS = ["draft", "baseline"] as const

type ViewChoice = ComparisonView | "same" | (typeof FULL_VERSIONS)[number]

/** What is chosen waits for the menu to close, as the page is laid out afresh for it. */
function ViewMenu({
  view,
  same,
  pages,
  menu: { choose, onOpenChangeComplete },
  triggerRef,
}: Pick<ShownProps, "view" | "same"> & {
  /** Given while the menu is what offers the review's pages. */
  pages: ReviewTabs | undefined
  menu: MenuChoice<ViewChoice>
  triggerRef: Ref<HTMLButtonElement>
}) {
  const { t } = useTranslation()
  return (
    <DropdownMenu onOpenChangeComplete={onOpenChangeComplete}>
      <DropdownMenuTrigger
        ref={triggerRef}
        aria-label={t("roadmaps.comparison.view.menuInUse", {
          view: t(`roadmaps.comparison.view.${view}`),
        })}
        // Small enough to leave "1 of 5" on one line at 320px, and as tall as the steps.
        render={
          <Button
            ref={pages?.controlRef}
            variant="secondary"
            size="sm"
            wrap
            className="self-stretch"
          />
        }
      >
        <SlidersHorizontalIcon
          data-icon="inline-start"
          aria-hidden="true"
          // The word needs the room more on the narrowest phone.
          className="hidden @min-[19rem]:block"
        />
        {t("roadmaps.comparison.view.menu")}
        <ChevronDownIcon data-icon="inline-end" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-auto">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            {t("roadmaps.comparison.view.label")}
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup value={view}>
            {COMPARISON_VIEWS.map((each) => (
              <DropdownMenuRadioItem
                key={each}
                value={each}
                closeOnClick
                onClick={() => {
                  choose(each)
                }}
              >
                {t(`roadmaps.comparison.view.${each}`)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        {same && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {
                choose("same")
              }}
            >
              <SameWords allOpen={same.allOpen} />
            </DropdownMenuItem>
          </>
        )}
        {pages && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>
                {t("roadmaps.review.readInFull")}
              </DropdownMenuLabel>
              {FULL_VERSIONS.map((page) => (
                <DropdownMenuItem
                  key={page}
                  onClick={() => {
                    choose(page)
                  }}
                >
                  {pages.labels[page]}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
