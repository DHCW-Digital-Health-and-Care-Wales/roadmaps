import { Link } from "@tanstack/react-router"
import { type RefObject, useRef } from "react"
import { useTranslation } from "react-i18next"

import { actionLinkClasses } from "@/components/layout/text-link-classes"
import { publicationState, type Roadmap } from "@/domain/roadmap/roadmap"
import { cn } from "@/lib/utils"

import type { PublishedStateTrigger } from "../../editing/published-state-action"
import { useDraftSnapshotReturn } from "../../editing/use-snapshot-return"
import { useSnapshotHistoryPanel } from "../../hooks/use-snapshot-history-panel"
import { tenantLinks } from "../../navigation/workspace-links"
import { useSnapshotsRepository } from "../../snapshots-repository-context"

const publicationLinkClasses = cn(
  actionLinkClasses,
  "scroll-m-2 hover:text-link-hover",
)

interface RoadmapPublicationControlsOptions {
  readonly roadmap: Roadmap
  /** Which visit to an item's address this is, if it is one (`useAddressVisit`). */
  readonly itemVisit: string | undefined
  /** The page has done with taking the reader to that item. */
  readonly itemSettledRef: RefObject<boolean>
  readonly tenantSlug: string | null
  readonly draftMode: boolean
  readonly contentReady: boolean
  /** Google Sheets-mode trigger (`EPC-028`: retires with Sheets mode). */
  readonly sheetsPublishedState: PublishedStateTrigger
  readonly unpublishHeaderTrigger: PublishedStateTrigger
  readonly headingRef: RefObject<HTMLHeadingElement | null>
  readonly saveButtonRef: RefObject<HTMLButtonElement | null>
}

/** Keeps the roadmap tools and notice links on the same routes and return-focus policy. */
export function useRoadmapPublicationControls({
  roadmap,
  itemVisit,
  itemSettledRef,
  tenantSlug,
  draftMode,
  contentReady,
  sheetsPublishedState,
  unpublishHeaderTrigger,
  headingRef,
  saveButtonRef,
}: RoadmapPublicationControlsOptions) {
  const { t } = useTranslation()
  const snapshotsRepository = useSnapshotsRepository(tenantSlug)
  const hasSnapshots = tenantSlug !== null && snapshotsRepository !== null
  const viewPublishedLinkRef = useRef<HTMLAnchorElement>(null)
  const reviewLinkRef = useRef<HTMLAnchorElement>(null)
  const snapshotsButtonRef = useRef<HTMLButtonElement>(null)
  const historyPanel = useSnapshotHistoryPanel(
    tenantSlug,
    roadmap.id,
    hasSnapshots,
    snapshotsButtonRef,
  )

  const {
    returning,
    recordTriggerVisit,
    recordReviewVisit,
    recordTransientVisit,
    recordHistoryVisit,
    recordContentHistoryVisit,
  } = useDraftSnapshotReturn({
    tenantSlug,
    roadmapId: roadmap.id,
    itemVisit,
    itemSettledRef,
    contentReady,
    triggerRef: viewPublishedLinkRef,
    reviewTriggerRef: reviewLinkRef,
    snapshotsTriggerRef: snapshotsButtonRef,
    saveTriggerRef: saveButtonRef,
    headingRef,
  })

  const links = tenantSlug === null ? null : tenantLinks(tenantSlug)
  const status = roadmap.draftStatus
  const publishedId = status?.publication?.snapshotId
  const reviewDraft =
    draftMode && roadmap.canPublish && !roadmap.published && status && links
      ? links.snapshot(roadmap.id, status.latestSnapshotId)
      : undefined

  const publishedActions =
    links && status && publishedId ? (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {publicationState(roadmap)?.kind === "draft-ahead" && (
          <Link
            ref={reviewLinkRef}
            {...links.comparison(
              roadmap.id,
              status.latestSnapshotId,
              publishedId,
            )}
            onClick={recordReviewVisit}
            className={publicationLinkClasses}
          >
            {roadmap.canPublish
              ? t("roadmaps.review.title")
              : t("roadmaps.draftStatus.seeChanges")}
          </Link>
        )}
        <Link
          ref={viewPublishedLinkRef}
          {...links.snapshot(roadmap.id, publishedId)}
          onClick={recordTriggerVisit}
          className={publicationLinkClasses}
        >
          {t("roadmaps.draftStatus.viewPublished")}
        </Link>
      </div>
    ) : undefined

  // Only the baseline follows the live publication. Never substitute a later save.
  const renderSavedReview = (snapshotId: string) => {
    if (
      !draftMode ||
      !roadmap.canPublish ||
      !links ||
      !status ||
      publishedId === snapshotId
    ) {
      return null
    }
    return (
      <Link
        {...(publishedId
          ? links.comparison(roadmap.id, snapshotId, publishedId)
          : links.snapshot(roadmap.id, snapshotId))}
        onClick={recordTransientVisit}
        className={publicationLinkClasses}
      >
        {publishedId
          ? t("roadmaps.review.title")
          : t("roadmaps.draftStatus.reviewDraft")}
      </Link>
    )
  }

  const selectHistorySnapshot = () => {
    recordHistoryVisit()
    historyPanel.navigateAway()
  }

  return {
    returning,
    headerPublishedState: !draftMode
      ? sheetsPublishedState
      : roadmap.published
        ? unpublishHeaderTrigger
        : null,
    publicationActions: reviewDraft ? (
      <Link
        {...reviewDraft}
        ref={reviewLinkRef}
        onClick={recordReviewVisit}
        className={cn(publicationLinkClasses, "text-link")}
      >
        {t("roadmaps.draftStatus.reviewDraft")}
      </Link>
    ) : (
      publishedActions
    ),
    reviewDraftMenuLink: reviewDraft && (
      <Link
        {...reviewDraft}
        onClick={recordTransientVisit}
        className="underline underline-offset-4"
      />
    ),
    renderSavedReview,
    history: hasSnapshots
      ? { ref: snapshotsButtonRef, onOpenHistory: historyPanel.open }
      : undefined,
    historyPanel,
    selectHistorySnapshot,
    recordContentHistoryVisit,
  }
}
