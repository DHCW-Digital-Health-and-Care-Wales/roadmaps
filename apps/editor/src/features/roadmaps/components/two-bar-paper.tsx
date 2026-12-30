import type { ReactNode, RefObject } from "react"
import { useTranslation } from "react-i18next"

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"

import { FrameBand } from "./frame-band"
import {
  FoldedCorner,
  PAPER_MARGIN_CLASSES,
  PaperBanner,
  PaperFrame,
  PaperSheet,
  PaperStrip,
  type PaperStripProps,
  StackedSheets,
} from "./paper-parts"
import { ReadingBarPlaceContext } from "./reading-bar-place"
import { REVIEW_PAGES, type ReviewTabs } from "./review-tabs"
import { STRIP_PART } from "./strip-room"
import { type PageTabsFocusProps, usePageFocus } from "./use-page-focus"
import { useTwoBars } from "./use-two-bars"

export interface TwoBarPaperProps extends PaperStripProps {
  /** The banner's accessible name: what the paper shows. */
  label: string
  bannerRef: RefObject<HTMLDivElement | null>
  /** On a review alone. */
  tabs?: ReviewTabs | undefined
  /** Whether `children` holds a reading bar, at its `useReadingBarPlace`. */
  hasReadingBar?: boolean
  banner: ReactNode
  children: ReactNode
}

/**
 * The plum frame and folded paper of a comparison, and of either of a review's versions in
 * full. As the page scrolls, only the strip and one row under it pin (STY-308 S5): the
 * reading bar, or the tabs where there is none and the strip can't hold them. The strip
 * takes the tabs in as the page's own go under it, where one row of it has the room.
 * Where it hasn't, the reading bar offers the pages (`useReadingBarPlace`). Nothing pins
 * in a window too short for it (`usePinning`).
 *
 * The room both bars take is kept clear from the start, pinned or not (`usePinnedInset`),
 * so that a change gone to, and what the keyboard reaches, comes clear of them both.
 */
export function TwoBarPaper({
  label,
  bannerRef,
  tabs,
  hasReadingBar = false,
  banner,
  children,
  ...stripProps
}: TwoBarPaperProps) {
  const { stripRowRef, strip, tabsBand, stripTakesTabs, readingBar } =
    useTwoBars({
      tabs,
      hasReadingBar,
      wordsOnStrip: Boolean(stripProps.besideCopyLink),
    })
  const { tabsProps, onContentBlur } = usePageFocus(
    {
      stripTakesTabs,
      onStrip: tabsBand.away,
      inBar: readingBar.offersPages,
    },
    tabs?.controlRef,
  )
  const pageTabs = tabs && (
    <PageTabs
      tabs={tabs}
      onStrip={tabsBand.away}
      isControl={!readingBar.offersPages}
      {...tabsProps}
    />
  )

  const paper = (
    <PaperFrame>
      <FrameBand
        slot="paper-strip"
        band={strip}
        // The row under it has its own.
        shadow={!tabsBand.stuck && !readingBar.band.stuck}
      >
        <PaperStrip
          {...stripProps}
          rowRef={stripRowRef}
          between={tabsBand.away && pageTabs}
        >
          {tabs && <UnseenTabs labels={tabs.labels} />}
        </PaperStrip>
      </FrameBand>
      <StackedSheets />
      <div className="relative bg-card text-card-foreground shadow-popup">
        <FoldedCorner />
        {tabs && (
          <FrameBand slot="paper-tabs" band={tabsBand} shadow>
            <div className={cn(PAPER_MARGIN_CLASSES, "bg-card pt-1.5 sm:pt-2")}>
              {/* Clear of the folded corner. */}
              <div className="pr-2 sm:pr-1">{pageTabs}</div>
            </div>
          </FrameBand>
        )}
        <PaperBanner
          bannerRef={bannerRef}
          label={label}
          className={cn("py-3.5 sm:py-4", tabs && "pt-2.5 sm:pt-2.5")}
        >
          {banner}
        </PaperBanner>
      </div>
      <ReadingBarPlaceContext value={readingBar}>
        {tabs ? (
          <TabsContent
            value={tabs.open}
            // Its own controls take the keyboard into it.
            tabIndex={undefined}
            onBlur={onContentBlur}
            className="flex flex-1 flex-col"
          >
            <PaperSheet>{children}</PaperSheet>
          </TabsContent>
        ) : (
          <PaperSheet>{children}</PaperSheet>
        )}
      </ReadingBarPlaceContext>
    </PaperFrame>
  )
  // Each page of a review is its own paper, whose tabs only ever have that page open.
  return tabs ? (
    <Tabs value={tabs.open} onValueChange={tabs.onChoose} className="flex-1">
      {paper}
    </Tabs>
  ) : (
    paper
  )
}

function PageTabs({
  tabs,
  onStrip,
  isControl,
  listRef,
  ...focusProps
}: PageTabsFocusProps & {
  tabs: ReviewTabs
  onStrip: boolean
  /** Whether these, not the reading bar's menu, choose the page where the reader is. */
  isControl: boolean
}) {
  const { t } = useTranslation()
  return (
    <TabsList
      ref={listRef}
      layout={onStrip ? "frame" : "equal"}
      aria-label={t("roadmaps.review.view")}
      {...focusProps}
    >
      {REVIEW_PAGES.map((page) => (
        <TabsTrigger
          key={page}
          value={page}
          data-page={page}
          ref={isControl && page === tabs.open ? tabs.controlRef : null}
        >
          {tabs.labels[page]}
        </TabsTrigger>
      ))}
    </TabsList>
  )
}

/** The tabs as wide as the strip would draw them, so that `fitsOnStrip` counts them. */
function UnseenTabs({ labels }: Pick<ReviewTabs, "labels">) {
  return (
    <div
      aria-hidden="true"
      className="invisible absolute inset-x-0 h-0 overflow-hidden"
    >
      <div {...STRIP_PART} className="flex w-max gap-1 text-body font-bold">
        {REVIEW_PAGES.map((page) => (
          <span
            key={page}
            className="px-3 whitespace-nowrap before:content-[attr(data-label)]"
            // Drawn from here, so that the page never holds the words twice.
            data-label={labels[page]}
          />
        ))}
      </div>
    </div>
  )
}
