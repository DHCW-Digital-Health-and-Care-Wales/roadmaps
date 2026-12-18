import { Link } from "@tanstack/react-router"
import { ArrowLeftIcon, EyeIcon, HistoryIcon } from "lucide-react"
import { type ReactNode, type RefObject, useRef } from "react"
import { useTranslation } from "react-i18next"

import { LEFT_OUT, leftOutFocus } from "@/components/layout/left-out"
import {
  PAGE_CONTAINER_BLEED_CLASSES,
  PAGE_CONTAINER_WIDTH_CLASSES,
} from "@/components/layout/page-container"
import {
  useMeasuredHeight,
  usePinnedInset,
  usePinning,
  useScrolledPast,
} from "@/components/layout/pinning"
import { actionLinkClasses } from "@/components/layout/text-link-classes"
import type {
  EffectiveSnapshotStatus,
  RoadmapSnapshotDetail,
} from "@/domain/roadmap/roadmap-snapshot"
import { TABLET_WIDTH, useMediaQuery } from "@/lib/use-media-query"
import { cn } from "@/lib/utils"

import { useCopySnapshotLink } from "../hooks/use-copy-snapshot-link"
import type { ItemsView } from "../hooks/use-items-view"
import { tenantLinks } from "../navigation/workspace-links"
import type { PlacementNavigation } from "../placement-navigation/use-placement-navigation"
import { snapshotBannerFacts } from "../snapshot-banner-facts"
import {
  CopySnapshotLinkButton,
  CopySnapshotLinkStatus,
} from "./copy-snapshot-link"
import { PinnedRoadmapTitle } from "./pinned-roadmap-title"
import { PlacementJumpRow } from "./placement-jump-row"
import { ProductDetails } from "./product-details"
import { RefreshButton } from "./refresh-button"

export interface FramedPaperSnapshotProps {
  tenantSlug: string
  roadmapId: string
  snapshot: RoadmapSnapshotDetail
  status: EffectiveSnapshotStatus
  bannerRef: RefObject<HTMLDivElement | null>
  /** Current roadmap assignment / access cue (kept separate from saved content). */
  access: ReactNode
  /** Optional alerts above the saved roadmap (e.g. `3R3` expired-session banner). */
  notice?: ReactNode
  /** Optional extra actions on the banner (reserved for STY-188 & STY-218). */
  bannerActions?: ReactNode
  fetching: boolean
  onRefresh: () => void
  navigation?: PlacementNavigation | undefined
  itemsView: ItemsView
  onChooseView: (view: ItemsView) => void
  children: ReactNode
}

/**
 * `F · Framed paper` read-only view for any saved snapshot older than the latest
 * shared draft, including an older published snapshot (`STY-188` D7, `STY-229` S2,
 * frames `1F1`–`1F4`):
 *
 * - Plum frame surrounding only the saved roadmap, with **Back to shared draft** and
 *   **Copy link** along its top edge.
 * - Stacked sheets and a folded top-right dog-ear corner above the paper sheet.
 * - Tilted **Read only** stamp with eye icon, status label (**Published version** or
 *   **Earlier version**), local monospace save time, author, optional **Last published**
 *   date, and wrapped save note in its original language.
 * - Pins the plum top bar, stacked sheets, folded corner, stamp, save time (and author
 *   on desktop), slim title, **Refresh**, and jump controls while scrolling; the save
 *   note, phone author, product details, and assignment cue scroll away (`LEFT_OUT`).
 */
export function FramedPaperSnapshot({
  tenantSlug,
  roadmapId,
  snapshot,
  status,
  bannerRef,
  access,
  notice,
  bannerActions,
  fetching,
  onRefresh,
  navigation,
  itemsView,
  onChooseView,
  children,
}: FramedPaperSnapshotProps) {
  const { t } = useTranslation()
  const tablet = useMediaQuery(TABLET_WIDTH)
  const links = tenantLinks(tenantSlug)
  const copyLink = useCopySnapshotLink()

  const pinning = usePinning()
  const placeRef = useRef<HTMLDivElement>(null)
  const headerRef = useRef<HTMLDivElement>(null)
  const stuck = useScrolledPast(placeRef, pinning)
  const flowHeight = useMeasuredHeight(headerRef, pinning && !stuck)
  const stuckHeight = useMeasuredHeight(headerRef, stuck)
  usePinnedInset("top", stuckHeight, pinning)

  const kindLabel = status.isPublished
    ? t("roadmaps.snapshots.kind.published")
    : t("roadmaps.snapshots.kind.earlier")
  const { savedTime, author, lastPublishedDate, note } = snapshotBannerFacts(
    snapshot,
    t,
  )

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
          onFocus={(event) => {
            if (!stuck) return
            const next = leftOutFocus(
              event.target,
              event.relatedTarget,
              event.currentTarget,
            )
            if (next === "release") {
              placeRef.current?.scrollIntoView({ block: "start" })
            } else {
              next?.focus()
            }
          }}
          className={cn(
            stuck && "fixed top-0 right-0 left-(--navigation-width) z-40",
          )}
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
                variant="frame"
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

            {/* Top of the paper sheet with the folded top-right dog-ear corner. */}
            <div
              className={cn(
                "relative bg-card px-4 text-card-foreground sm:px-7",
                stuck ? "border-b-4 border-border pb-3" : "shadow-popup",
              )}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 32 32"
                className="pointer-events-none absolute top-0 right-0 size-6 sm:size-8"
              >
                <polygon
                  points="0,0 32,0 32,32"
                  className="fill-snapshot-frame"
                />
                <polygon points="0,0 32,32 0,32" className="fill-border" />
              </svg>

              {notice !== undefined && notice !== null && !stuck && (
                <div className="pt-4">{notice}</div>
              )}

              {/* Version banner (arrival focus landmark). */}
              <div
                ref={bannerRef}
                role="region"
                aria-label={kindLabel}
                tabIndex={-1}
                className={cn(
                  "flex flex-col gap-2.5 border-b-2 border-dotted border-input outline-none focus-visible:focus-ring",
                  stuck ? "py-2.5 sm:py-3" : "py-3.5 sm:py-4",
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pr-6 sm:pr-9">
                  <div className="flex min-w-0 flex-col gap-0.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4 sm:gap-y-1">
                    <div className="inline-flex items-center gap-1.5 text-body font-bold text-snapshot-frame sm:gap-2 sm:text-heading-m">
                      <HistoryIcon
                        aria-hidden="true"
                        className="size-4 shrink-0 sm:size-6"
                      />
                      <span>{kindLabel}</span>
                    </div>
                    {savedTime !== undefined && (
                      <time
                        dateTime={snapshot.createdAt}
                        className="font-mono text-body-xs font-bold text-snapshot-frame tabular-nums sm:border-l sm:border-border sm:pl-4 sm:text-body"
                      >
                        {savedTime}
                      </time>
                    )}
                    <span className="hidden text-body-xs text-foreground sm:inline">
                      {t("roadmaps.snapshots.savedBy", { author })}
                    </span>
                  </div>
                  <span
                    data-slot="read-only-stamp"
                    className="inline-flex shrink-0 -rotate-3 items-center gap-1.5 border-4 border-double border-snapshot-frame px-2 py-1 font-mono text-body-xs font-bold whitespace-nowrap text-snapshot-frame uppercase sm:gap-2 sm:px-3 sm:py-1.5 sm:text-heading-s"
                  >
                    <EyeIcon
                      aria-hidden="true"
                      className="size-4 shrink-0 sm:size-5"
                    />
                    {t("roadmaps.snapshots.readOnlyStamp")}
                  </span>
                </div>

                {/* Scroll-away summary: phone author, last published date, wrapped save note, and published shortcut. */}
                <div
                  className={cn(
                    stuck
                      ? "sr-only"
                      : "flex flex-wrap items-start justify-between gap-x-6 gap-y-2.5",
                  )}
                  {...(stuck ? LEFT_OUT : {})}
                >
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="text-body-xs text-foreground sm:hidden">
                      {t("roadmaps.snapshots.savedBy", { author })}
                    </span>
                    {lastPublishedDate !== undefined && (
                      <span className="text-body-xs text-muted-foreground">
                        {t("roadmaps.snapshots.lastPublished", {
                          date: lastPublishedDate,
                        })}
                      </span>
                    )}
                    {note !== null && (
                      <p className="text-body-xs wrap-anywhere whitespace-pre-line text-foreground sm:text-body">
                        {note}
                      </p>
                    )}
                    {status.otherPublishedSnapshotId !== null && (
                      <Link
                        {...links.snapshot(
                          roadmapId,
                          status.otherPublishedSnapshotId,
                        )}
                        className={cn(
                          actionLinkClasses,
                          "w-fit text-link hover:text-link-hover",
                        )}
                      >
                        {t("roadmaps.draftStatus.viewPublished")}
                      </Link>
                    )}
                  </div>
                  {bannerActions !== undefined && bannerActions !== null && (
                    <div className="flex flex-wrap items-center gap-3">
                      {bannerActions}
                    </div>
                  )}
                </div>
              </div>

              {/* Saved roadmap title, Refresh, saved facts/details, current leads and jump nav. */}
              <div
                className={cn(
                  "flex flex-col",
                  stuck ? "gap-2.5 pt-2.5" : "gap-3 pt-4",
                )}
              >
                <div className="flex min-w-0 items-center justify-between gap-3">
                  <PinnedRoadmapTitle
                    title={snapshot.roadmap.title}
                    stuck={stuck}
                  />
                  <RefreshButton fetching={fetching} onRefresh={onRefresh} />
                </div>

                <div
                  className={cn(stuck ? "sr-only" : "flex flex-col gap-3")}
                  {...(stuck ? LEFT_OUT : {})}
                >
                  <ProductDetails roadmap={snapshot.roadmap} />
                  {access}
                </div>

                <PlacementJumpRow
                  tablet={tablet}
                  stuck={stuck}
                  navigation={navigation}
                  itemsView={itemsView}
                  onChooseView={onChooseView}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Continuation of the folded paper sheet holding the saved items. */}
      <div className="flex flex-1 flex-col bg-card px-4 pt-6 pb-8 text-card-foreground shadow-popup sm:px-7">
        {children}
      </div>
    </div>
  )
}
