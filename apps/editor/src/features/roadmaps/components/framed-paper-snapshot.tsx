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
import { TABLET_WIDTH, useMediaQuery } from "@/lib/use-media-query"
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
import { PublishVersionButton } from "./publish-version-button"
import { RefreshButton } from "./refresh-button"
import { SnapshotsButton } from "./snapshots-button"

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
  /** **Compare with…**, beside **History** (`STY-286` S1). */
  compareWith: ReactNode
  /**
   * Opens exact-version publish confirmation for this snapshot (`STY-218` D2). Rendered
   * in the scrollable banner summary (scrolling away with the save note so the pinned
   * header stays clean) only when `roadmap.canPublish && !status.isPublished`.
   */
  onPublishVersion?: ((from: HTMLElement | null) => void) | undefined
  /** Whether a publish write is in flight. */
  publishingVersion?: boolean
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
  compareWith: ReactNode
  onPublishVersion?: ((from: HTMLElement | null) => void) | undefined
  publishingVersion: boolean
}

function SnapshotBannerSummary({
  roadmapId,
  stuck,
  facts,
  otherPublishedSnapshotId,
  onOpenHistory,
  compareWith,
  onPublishVersion,
  publishingVersion,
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
        {compareWith}
        {onPublishVersion !== undefined && (
          <PublishVersionButton
            savedTime={facts.savedTime}
            pending={publishingVersion}
            onPublish={onPublishVersion}
          />
        )}
      </div>
    </div>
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
 *   **Earlier version**), local monospace save time, and non-wrapping tilted **Read only**
 *   stamp (beside them whenever the `10rem` heading column and stamp fit, wrapping
 *   right-aligned underneath on narrow screens when longer copy like Welsh **Darllen yn
 *   unig** needs room, and visually hidden via `max-sm:sr-only` while stuck on phone so
 *   the pinned bar stays slim while assistive technology keeps the read-only cue).
 * - Scroll-away banner summary holding **Saved by**, optional **Last published** date,
 *   wrapped save note, **View published version**, **History** (`STY-251`), **Compare
 *   with…** (`STY-286`) and **Publish this version** (`LEFT_OUT` while stuck).
 * - Pinned fixed header ends directly at the dotted line with `shadow-popup`; inline
 *   notices, roadmap `<h1>`, **Refresh**, product details, assigned leads, and placement
 *   jump controls live in the scrolling paper continuation below `placeRef`.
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
  compareWith,
  onPublishVersion,
  publishingVersion = false,
  navigation,
  itemsView,
  onChooseView,
  children,
}: FramedPaperSnapshotProps) {
  const { t } = useTranslation()
  const tablet = useMediaQuery(TABLET_WIDTH)

  const kindLabel = t(`roadmaps.snapshots.kind.${snapshotKind(status)}`)
  const facts = snapshotBannerFacts(snapshot, t)

  return (
    <FramedPaper
      roadmapId={roadmapId}
      label={kindLabel}
      bannerRef={bannerRef}
      copyLinkName={t("roadmaps.snapshots.copyLinkName")}
      banner={(stuck) => (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6 sm:flex-nowrap sm:gap-3 sm:pr-9">
            <div className="@container min-w-0 flex-[1_1_10rem]">
              <div className="flex flex-col gap-0.5 @lg:flex-row @lg:flex-wrap @lg:items-center @lg:gap-x-4 @lg:gap-y-1">
                <div className="inline-flex min-w-0 items-center gap-1.5 text-body font-bold text-snapshot-frame sm:gap-2 sm:text-heading-m">
                  <HistoryIcon
                    aria-hidden="true"
                    className="size-4 shrink-0 sm:size-6"
                  />
                  <span className="wrap-break-word">{kindLabel}</span>
                </div>
                {facts.savedTime !== undefined && (
                  <time
                    dateTime={snapshot.createdAt}
                    className="font-mono text-body-xs font-bold text-snapshot-frame tabular-nums sm:text-body @lg:border-l @lg:border-border @lg:pl-4"
                  >
                    {facts.savedTime}
                  </time>
                )}
              </div>
            </div>
            <span
              data-slot="read-only-stamp"
              className={cn(
                "inline-flex shrink-0 -rotate-3 items-center gap-1.5 border-4 border-double border-snapshot-frame px-2 py-1 font-mono text-body-xs font-bold whitespace-nowrap text-snapshot-frame uppercase max-sm:ml-auto sm:gap-2 sm:px-3 sm:py-1.5 sm:text-heading-s",
                stuck && "max-sm:sr-only",
              )}
            >
              <EyeIcon
                aria-hidden="true"
                className="size-4 shrink-0 sm:size-5"
              />
              {t("roadmaps.snapshots.readOnlyStamp")}
            </span>
          </div>

          <SnapshotBannerSummary
            roadmapId={roadmapId}
            stuck={stuck}
            facts={facts}
            otherPublishedSnapshotId={status.otherPublishedSnapshotId}
            onOpenHistory={onOpenHistory}
            compareWith={compareWith}
            onPublishVersion={onPublishVersion}
            publishingVersion={publishingVersion}
          />
        </>
      )}
    >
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
    </FramedPaper>
  )
}
