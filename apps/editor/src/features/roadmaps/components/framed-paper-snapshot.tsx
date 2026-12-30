import { Link } from "@tanstack/react-router"
import { EyeIcon, HistoryIcon } from "lucide-react"
import type { ReactNode, RefObject } from "react"
import { useTranslation } from "react-i18next"

import { LEFT_OUT } from "@/components/layout/left-out"
import { actionLinkClasses } from "@/components/layout/text-link-classes"
import {
  snapshotKind,
  type EffectiveSnapshotStatus,
  type RoadmapSnapshotDetail,
} from "@/domain/roadmap/roadmap-snapshot"
import {
  TABLET_WIDTH,
  useMediaQuery,
  WIDER_THAN_A_PHONE,
} from "@/lib/use-media-query"
import { cn } from "@/lib/utils"

import type { ItemsView } from "../hooks/use-items-view"
import { useWorkspaceLinks } from "../navigation/workspace-links"
import type { PlacementNavigation } from "../placement-navigation/use-placement-navigation"
import {
  snapshotBannerFacts,
  type SnapshotBannerFacts,
} from "../snapshot-banner-facts"
import { ContentText } from "./content-text"
import { FramedPaper } from "./framed-paper"
import { PlacementJumpRow } from "./placement-jump-row"
import { ProductDetails } from "./product-details"
import { RefreshButton } from "./refresh-button"
import type { ReviewTabs } from "./review-tabs"
import { SnapshotsButton } from "./snapshots-button"
import { TwoBarPaper } from "./two-bar-paper"

export interface FramedPaperSnapshotProps {
  roadmapId: string
  snapshot: RoadmapSnapshotDetail
  status: EffectiveSnapshotStatus
  bannerRef: RefObject<HTMLDivElement | null>
  /** **History** of the product details, at their foot once opened (`STY-289` S8). */
  productDetailsHistory: ReactNode
  /** Current roadmap assignment / access cue (kept separate from saved content). */
  access: ReactNode
  /** Optional alerts above the saved roadmap title (e.g. `3R3` expired-session banner or publish outcome). */
  notice?: ReactNode
  fetching: boolean
  onRefresh: () => void
  /** Reopens the **Version history** panel from this read-only banner (`STY-188` D6, D17; `STY-251`). */
  onOpenHistory?: ((from: HTMLElement | null) => void) | undefined
  /** Actions for this save or reviewed pair. */
  actions: ReactNode
  /** Given on a review, which offers the other version among them. */
  tabs?: ReviewTabs | undefined
  /** The individual save's address when the page URL points to the pair. */
  copyPath?: string | undefined
  /** Omitted when no placements show (an empty snapshot): hides the whole jump row, including the phone view switch. */
  navigation?: PlacementNavigation | undefined
  itemsView: ItemsView
  onChooseView: (view: ItemsView) => void
  children: ReactNode
}

interface SnapshotBannerSummaryProps {
  roadmapId: string
  stuck: boolean
  facts: SnapshotBannerFacts
  otherPublishedSnapshotId: string | null
  onOpenHistory?: ((from: HTMLElement | null) => void) | undefined
  actions: ReactNode
}

function SnapshotBannerSummary({
  roadmapId,
  stuck,
  facts,
  otherPublishedSnapshotId,
  onOpenHistory,
  actions,
}: SnapshotBannerSummaryProps) {
  const { t } = useTranslation()
  const links = useWorkspaceLinks()

  return (
    <div
      className={cn(
        stuck
          ? "sr-only"
          : "flex flex-wrap items-start justify-between gap-x-6 gap-y-2.5",
      )}
      {...(stuck ? LEFT_OUT : {})}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-body-xs text-foreground">
          {t("roadmaps.snapshots.savedBy", { author: facts.author })}
        </span>
        {facts.lastPublishedDate !== undefined && (
          <span className="text-body-xs text-muted-foreground">
            {t("roadmaps.snapshots.lastPublished", {
              date: facts.lastPublishedDate,
            })}
          </span>
        )}
        {facts.note !== null && (
          <p className="text-body-xs wrap-anywhere whitespace-pre-line text-foreground sm:text-body">
            {facts.note}
          </p>
        )}
        {"snapshot" in links && otherPublishedSnapshotId !== null && (
          <Link
            {...links.snapshot(roadmapId, otherPublishedSnapshotId)}
            className={cn(
              actionLinkClasses,
              "w-fit text-link hover:text-link-hover",
            )}
          >
            {t("roadmaps.draftStatus.viewPublished")}
          </Link>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {onOpenHistory !== undefined && (
          <SnapshotsButton onOpenHistory={onOpenHistory} />
        )}
        {actions}
      </div>
    </div>
  )
}

/** That a saved version can't be edited, as text with an icon that looks like no control. */
function ReadOnlyWords({ className }: { className?: string | undefined }) {
  const { t } = useTranslation()
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-body-xs whitespace-nowrap",
        className,
      )}
    >
      <EyeIcon aria-hidden="true" className="size-4 shrink-0" />
      {t("roadmaps.snapshots.readOnly")}
    </span>
  )
}

/**
 * `F · Framed paper` read-only view for every saved snapshot — published version,
 * unpublished latest draft, or earlier version (`STY-229` S2, `STY-250` D1–D5):
 *
 * - Plum frame surrounding only the saved roadmap, with **Back to shared draft** and
 *   **Copy link** along its top edge.
 * - Stacked sheets and a folded top-right dog-ear corner above the paper sheet.
 * - Mutually exclusive status heading (**Published version**, **Latest draft**, or
 *   **Earlier version**) and local monospace save time.
 * - **Read only** in plain words, once at any width (`STY-305`): beside **Copy link**, or
 *   on a phone after the save time, where it is only visually hidden while stuck.
 * - Scroll-away banner summary holding **Saved by**, optional **Last published** date,
 *   wrapped save note, **View published version**, **History** (`STY-251`), **Compare
 *   with…** (`STY-286`) and **Publish this version** (`LEFT_OUT` while stuck).
 * - Pinned fixed header ends directly at the dotted line with `shadow-popup`; inline
 *   notices, roadmap `<h1>`, **Refresh**, product details, assigned leads, and placement
 *   jump controls live in the scrolling paper continuation below `placeRef`.
 * - As a page of a review, given `tabs`, it is on `TwoBarPaper`, where the heading and save
 *   time scroll away too (`STY-308` S5).
 */
export function FramedPaperSnapshot({
  roadmapId,
  snapshot,
  status,
  bannerRef,
  productDetailsHistory,
  access,
  notice,
  fetching,
  onRefresh,
  onOpenHistory,
  actions,
  tabs,
  copyPath,
  navigation,
  itemsView,
  onChooseView,
  children,
}: FramedPaperSnapshotProps) {
  const { t } = useTranslation()
  const tablet = useMediaQuery(TABLET_WIDTH)
  const phone = !useMediaQuery(WIDER_THAN_A_PHONE)

  const kindLabel = t(`roadmaps.snapshots.kind.${snapshotKind(status)}`)
  const facts = snapshotBannerFacts(snapshot, t)

  const banner = (stuck: boolean) => (
    <>
      {/* Clear of the folded corner, which a review's tabs meet first. */}
      <div className={cn("@container", !tabs && "pr-6 sm:pr-9")}>
        <div className="flex flex-col gap-0.5 @lg:flex-row @lg:flex-wrap @lg:items-center @lg:gap-x-4 @lg:gap-y-1">
          <div className="inline-flex min-w-0 items-center gap-1.5 text-body font-bold text-snapshot-frame sm:gap-2 sm:text-heading-m">
            <HistoryIcon
              aria-hidden="true"
              className="size-4 shrink-0 sm:size-6"
            />
            <span className="wrap-break-word">{kindLabel}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 @lg:contents">
            {facts.savedTime !== undefined && (
              <time
                dateTime={snapshot.createdAt}
                className="font-mono text-body-xs font-bold text-snapshot-frame tabular-nums sm:text-body @lg:border-l @lg:border-border @lg:pl-4"
              >
                {facts.savedTime}
              </time>
            )}
            {phone && (
              <ReadOnlyWords
                className={stuck ? "sr-only" : "text-snapshot-frame"}
              />
            )}
          </div>
        </div>
      </div>

      <SnapshotBannerSummary
        roadmapId={roadmapId}
        stuck={stuck}
        facts={facts}
        otherPublishedSnapshotId={tabs ? null : status.otherPublishedSnapshotId}
        onOpenHistory={onOpenHistory}
        actions={actions}
      />
    </>
  )
  const paper = {
    roadmapId,
    label: kindLabel,
    copyPath,
    bannerRef,
    copyLinkName: t("roadmaps.snapshots.copyLinkName"),
    besideCopyLink: !phone && <ReadOnlyWords />,
  }
  const content = (
    <>
      {notice !== undefined && notice !== null && (
        <div className="pb-4">{notice}</div>
      )}

      <div className="flex flex-col gap-3">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <h1 className="min-w-0 text-heading-l text-pretty wrap-break-word sm:text-heading-xl">
            <ContentText value={snapshot.roadmap.title} />
          </h1>
          <RefreshButton fetching={fetching} onRefresh={onRefresh} />
        </div>

        <ProductDetails
          roadmap={snapshot.roadmap}
          // Out by the button's padding, so its icon lines up with the text above it.
          actions={<div className="-ml-2.5">{productDetailsHistory}</div>}
        />
        {access}

        {navigation && (
          <PlacementJumpRow
            tablet={tablet}
            navigation={navigation}
            itemsView={itemsView}
            onChooseView={onChooseView}
          />
        )}
      </div>

      <div className="flex flex-1 flex-col pt-6">{children}</div>
    </>
  )
  return tabs ? (
    <TwoBarPaper {...paper} tabs={tabs} banner={banner(false)}>
      {content}
    </TwoBarPaper>
  ) : (
    <FramedPaper {...paper} banner={banner}>
      {content}
    </FramedPaper>
  )
}
