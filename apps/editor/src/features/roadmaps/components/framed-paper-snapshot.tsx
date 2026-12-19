import { Link } from "@tanstack/react-router"
import { ArrowLeftIcon, EyeIcon, HistoryIcon } from "lucide-react"
import type { ReactNode, RefObject } from "react"
import { useTranslation } from "react-i18next"

import { LEFT_OUT } from "@/components/layout/left-out"
import {
  PAGE_CONTAINER_BLEED_CLASSES,
  PAGE_CONTAINER_WIDTH_CLASSES,
} from "@/components/layout/page-container"
import { actionLinkClasses } from "@/components/layout/text-link-classes"
import {
  STICKY_HEADER_FIXED_CLASSES,
  usePinnedHeader,
} from "@/components/layout/use-pinned-header"
import {
  snapshotKind,
  type EffectiveSnapshotStatus,
  type RoadmapSnapshotDetail,
} from "@/domain/roadmap/roadmap-snapshot"
import { TABLET_WIDTH, useMediaQuery } from "@/lib/use-media-query"
import { cn } from "@/lib/utils"

import { useCopySnapshotLink } from "../hooks/use-copy-snapshot-link"
import type { ItemsView } from "../hooks/use-items-view"
import { useWorkspaceLinks } from "../navigation/workspace-links"
import type { PlacementNavigation } from "../placement-navigation/use-placement-navigation"
import {
  snapshotBannerFacts,
  type SnapshotBannerFacts,
} from "../snapshot-banner-facts"
import { ContentText } from "./content-text"
import {
  CopySnapshotLinkButton,
  CopySnapshotLinkStatus,
} from "./copy-snapshot-link"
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
  /** Current roadmap assignment / access cue (kept separate from saved content). */
  access: ReactNode
  /** Optional alerts above the saved roadmap title (e.g. `3R3` expired-session banner or publish outcome). */
  notice?: ReactNode
  fetching: boolean
  onRefresh: () => void
  /** Reopens the **Version history** panel from this read-only banner (`STY-188` D6, D17; `STY-251`). */
  onOpenHistory?: ((from: HTMLElement | null) => void) | undefined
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
  onPublishVersion?: ((from: HTMLElement | null) => void) | undefined
  publishingVersion: boolean
}

function SnapshotBannerSummary({
  roadmapId,
  stuck,
  facts,
  otherPublishedSnapshotId,
  onOpenHistory,
  onPublishVersion,
  publishingVersion,
}: SnapshotBannerSummaryProps) {
  const { t } = useTranslation()
  const links = useWorkspaceLinks()
  const hasActions =
    onOpenHistory !== undefined || onPublishVersion !== undefined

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
      {hasActions && (
        <div className="flex flex-wrap items-center gap-2">
          {onOpenHistory !== undefined && (
            <SnapshotsButton onOpenHistory={onOpenHistory} />
          )}
          {onPublishVersion !== undefined && (
            <PublishVersionButton
              savedTime={facts.savedTime}
              pending={publishingVersion}
              onPublish={onPublishVersion}
            />
          )}
        </div>
      )}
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
 *   wrapped save note, **View published version**, **History** (`STY-251`), and **Publish
 *   this version** (`LEFT_OUT` while stuck).
 * - Pinned fixed header ends directly at the dotted line with `shadow-popup`; inline
 *   notices, roadmap `<h1>`, **Refresh**, product details, assigned leads, and placement
 *   jump controls live in the scrolling paper continuation below `placeRef`.
 */
export function FramedPaperSnapshot({
  roadmapId,
  snapshot,
  status,
  bannerRef,
  access,
  notice,
  fetching,
  onRefresh,
  onOpenHistory,
  onPublishVersion,
  publishingVersion = false,
  navigation,
  itemsView,
  onChooseView,
  children,
}: FramedPaperSnapshotProps) {
  const { t } = useTranslation()
  const tablet = useMediaQuery(TABLET_WIDTH)
  const links = useWorkspaceLinks()
  const copyLink = useCopySnapshotLink()
  const { placeRef, headerRef, stuck, flowHeight, onFocus } = usePinnedHeader()

  const kindLabel = t(`roadmaps.snapshots.kind.${snapshotKind(status)}`)
  const facts = snapshotBannerFacts(snapshot, t)

  return (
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
              <CopySnapshotLinkButton
                copied={copyLink.feedback?.kind === "copied"}
                onCopy={copyLink.copy}
              />
              <CopySnapshotLinkStatus
                feedback={copyLink.feedback}
                message={copyLink.message}
                className="w-full font-bold text-snapshot-frame-foreground"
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
                aria-label={kindLabel}
                tabIndex={-1}
                className={cn(
                  "flex flex-col gap-2.5 border-b-2 border-dotted border-input px-4 outline-none focus-visible:focus-ring sm:px-7",
                  stuck ? "py-2.5 sm:py-3" : "py-3.5 sm:py-4",
                )}
              >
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
                  onPublishVersion={onPublishVersion}
                  publishingVersion={publishingVersion}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Continuation of the folded paper sheet: notices, title, details, leads, jump nav, and saved items. */}
      <div className="relative flex flex-1 flex-col bg-card px-4 pt-4 pb-8 text-card-foreground shadow-popup sm:px-7">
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

          <ProductDetails roadmap={snapshot.roadmap} />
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
      </div>
    </div>
  )
}
