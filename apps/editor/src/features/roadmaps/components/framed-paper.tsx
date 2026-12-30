import { Link } from "@tanstack/react-router"
import { ArrowLeftIcon } from "lucide-react"
import type { ReactNode, Ref, RefObject } from "react"
import { useTranslation } from "react-i18next"

import {
  PAGE_CONTAINER_BLEED_CLASSES,
  PAGE_CONTAINER_WIDTH_CLASSES,
} from "@/components/layout/page-container"
import { actionLinkClasses } from "@/components/layout/text-link-classes"
import {
  STICKY_HEADER_FIXED_CLASSES,
  usePinnedHeader,
} from "@/components/layout/use-pinned-header"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useLanguage } from "@/i18n"
import { cn } from "@/lib/utils"

import { useCopySnapshotLink } from "../hooks/use-copy-snapshot-link"
import { useWorkspaceLinks } from "../navigation/workspace-links"
import {
  CopySnapshotLinkButton,
  CopySnapshotLinkStatus,
} from "./copy-snapshot-link"

/** What a review of a draft can be read as: its changes, or either version in full. */
export type ReviewPage = "changes" | "draft" | "baseline"

/** The pages of a review, as tabs along the top of the paper of the one `open`. */
export interface ReviewTabs {
  readonly open: ReviewPage
  readonly labels: Readonly<Record<ReviewPage, string>>
  readonly onChoose: (page: ReviewPage) => void
  /** The open page's tab, which takes focus as the page chosen opens. */
  readonly openTabRef: Ref<HTMLButtonElement>
}

const REVIEW_PAGES = ["changes", "draft", "baseline"] as const

export interface FramedPaperProps {
  roadmapId: string
  /** The banner's accessible name: what the paper shows. */
  label: string
  bannerRef: RefObject<HTMLDivElement | null>
  /** Copy link's accessible name, starting with its visible label. */
  copyLinkName: string
  copyPath?: string | undefined
  /** Words about the whole paper, beside Copy link. */
  besideCopyLink?: ReactNode
  /** On a review alone. They stay in the pinned header. */
  tabs?: ReviewTabs | undefined
  /**
   * Given, the header pins as soon as its slim form fits, so that the controls it keeps
   * never leave the screen: what in that form can change its height, bar the plum
   * bar's own words.
   */
  slimContent?: string
  /** The top of the paper, slimmed while `stuck` to the top of the screen. */
  banner: (stuck: boolean) => ReactNode
  children: ReactNode
}

/**
 * The plum frame and folded paper that saved versions are read on, one at a time
 * (`FramedPaperSnapshot`) or two compared (`LoadedComparisonView`): **Back to shared draft**
 * and **Copy link** along its top edge, then stacked sheets, a dog-ear corner and the
 * `banner`, which pin to the top of the screen together and end at the dotted line.
 * `children` is the rest of the paper, which scrolls away. A review's `tabs` come first in
 * the `banner`'s part, and the rest of the paper is their panel.
 */
export function FramedPaper({
  roadmapId,
  label,
  bannerRef,
  copyLinkName,
  copyPath,
  besideCopyLink,
  tabs,
  slimContent,
  banner,
  children,
}: FramedPaperProps) {
  const { t } = useTranslation()
  const language = useLanguage()
  const links = useWorkspaceLinks()
  const copyLink = useCopySnapshotLink(copyPath)
  const { placeRef, headerRef, stuck, flowHeight, onFocus } = usePinnedHeader(
    slimContent === undefined
      ? undefined
      : [
          language,
          copyLink.message,
          tabs && Object.values(tabs.labels),
          slimContent,
        ].join(" "),
  )

  const sheet = (
    <div className="relative flex flex-1 flex-col bg-card px-4 pt-4 pb-8 text-card-foreground shadow-popup sm:px-7">
      {children}
    </div>
  )
  const paper = (
    <div
      data-slot="framed-paper-snapshot"
      className={cn(
        PAGE_CONTAINER_BLEED_CLASSES,
        "flex flex-1 flex-col bg-snapshot-frame px-2 pb-2 sm:px-2.5 sm:pb-2.5",
      )}
    >
      <div ref={placeRef} style={stuck ? { height: flowHeight } : undefined}>
        <div
          ref={headerRef}
          data-slot="snapshot-sticky-header"
          data-stuck={stuck || undefined}
          onFocus={onFocus}
          className={cn(stuck && STICKY_HEADER_FIXED_CLASSES)}
        >
          <div
            className={cn(
              stuck && PAGE_CONTAINER_WIDTH_CLASSES,
              stuck && "bg-snapshot-frame px-2 shadow-popup sm:px-2.5",
            )}
          >
            {/* Plum top bar: Back to shared draft + Copy link stay pinned while scrolling. */}
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-2.5 py-2 text-snapshot-frame-foreground sm:px-5 sm:py-2.5">
              <Link
                {...links.roadmap(roadmapId)}
                className={cn(
                  actionLinkClasses,
                  "text-snapshot-frame-foreground hover:decoration-2",
                )}
              >
                <ArrowLeftIcon aria-hidden="true" className="size-4 shrink-0" />
                {t("roadmaps.snapshots.backToDraft")}
              </Link>
              <div className="flex items-center gap-4">
                {besideCopyLink}
                <CopySnapshotLinkButton
                  copied={copyLink.feedback?.kind === "copied"}
                  name={copyLinkName}
                  onCopy={copyLink.copy}
                />
              </div>
              <CopySnapshotLinkStatus
                feedback={copyLink.feedback}
                message={copyLink.message}
                className="w-full font-bold wrap-anywhere text-snapshot-frame-foreground"
              />
            </div>

            {/* Stacked sheets above the folded paper. */}
            <div aria-hidden="true" className="relative mx-2.5 h-3 sm:mx-4">
              <div className="absolute top-0 right-6 left-4 h-1 bg-border sm:right-9 sm:left-7" />
              <div className="absolute top-1.5 right-4 left-0 h-1 bg-secondary" />
            </div>

            {/* Top of the paper sheet with folded top-right dog-ear corner, ending at the dotted line. */}
            <div
              className={cn(
                "relative bg-card text-card-foreground",
                !stuck && "shadow-popup",
              )}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 32 32"
                className="pointer-events-none absolute top-0 right-0 z-10 size-6 sm:size-8"
              >
                <polygon
                  points="0,0 32,0 32,32"
                  className="fill-snapshot-frame"
                />
                <polygon points="0,0 32,32 0,32" className="fill-border" />
              </svg>

              {/* Version banner (arrival focus landmark). */}
              <div
                ref={bannerRef}
                role="region"
                aria-label={label}
                tabIndex={-1}
                className={cn(
                  "flex flex-col gap-2.5 border-b-2 border-dotted border-input px-4 outline-none focus-visible:focus-ring sm:px-7",
                  stuck ? "py-2.5 sm:py-3" : "py-3.5 sm:py-4",
                  tabs && "pt-1.5 sm:pt-2",
                )}
              >
                {tabs && (
                  // Clear of the folded corner.
                  <div className="pr-2 sm:pr-1">
                    <TabsList
                      layout="equal"
                      aria-label={t("roadmaps.review.view")}
                    >
                      {REVIEW_PAGES.map((page) => (
                        <TabsTrigger
                          key={page}
                          value={page}
                          ref={page === tabs.open ? tabs.openTabRef : null}
                        >
                          {tabs.labels[page]}
                        </TabsTrigger>
                      ))}
                    </TabsList>
                  </div>
                )}
                {banner(stuck)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Continuation of the folded paper sheet. */}
      {tabs ? (
        <TabsContent
          value={tabs.open}
          // Its own controls take the keyboard into it.
          tabIndex={undefined}
          className="flex flex-1 flex-col"
        >
          {sheet}
        </TabsContent>
      ) : (
        sheet
      )}
    </div>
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
