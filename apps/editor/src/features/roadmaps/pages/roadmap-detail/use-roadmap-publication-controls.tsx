import { Link, useRouter } from "@tanstack/react-router"
import { type RefObject, useRef } from "react"
import { useTranslation } from "react-i18next"

import { actionLinkClasses } from "@/components/layout/text-link-classes"
import { buttonVariants } from "@/components/ui/button"
import { publicationState, type Roadmap } from "@/domain/roadmap/roadmap"
import { cn } from "@/lib/utils"

import { SnapshotsButton } from "../../components/snapshots-button"
import type { PublishedStateTrigger } from "../../editing/published-state-action"
import { useDraftSnapshotReturn } from "../../editing/use-snapshot-return"
import { useSnapshotHistoryPanel } from "../../hooks/use-snapshot-history-panel"
import { tenantLinks } from "../../navigation/workspace-links"
import { useSnapshotsRepository } from "../../snapshots-repository-context"

interface RoadmapPublicationControlsOptions {
  readonly roadmap: Roadmap
  readonly tenantSlug: string | null
  readonly draftMode: boolean
  readonly contentReady: boolean
  /** Google Sheets-mode trigger (`EPC-028`: retires with Sheets mode). */
  readonly sheetsPublishedState: PublishedStateTrigger
  readonly unpublishHeaderTrigger: PublishedStateTrigger
  readonly headingRef: RefObject<HTMLHeadingElement | null>
  readonly saveButtonRef: RefObject<HTMLButtonElement | null>
}

/**
 * Coordinates `RoadmapView`'s publication and version-history controls: derives
 * `RoadmapHeader`'s publication trigger and trailing Design `3A` action slots
 * (`See what's changed`, `View published version`, `Publish latest`, `History`), owns their snapshot-return
 * focus refs (`useDraftSnapshotReturn`), and exposes `historyPanel` and
 * `selectHistorySnapshot` from which `RoadmapView` renders the page-body
 * `SnapshotHistoryPanel`.
 */
export function useRoadmapPublicationControls({
  roadmap,
  tenantSlug,
  draftMode,
  contentReady,
  sheetsPublishedState,
  unpublishHeaderTrigger,
  headingRef,
  saveButtonRef,
}: RoadmapPublicationControlsOptions) {
  const { t } = useTranslation()
  const router = useRouter()
  const snapshotsRepository = useSnapshotsRepository(tenantSlug)
  const hasSnapshots = tenantSlug !== null && snapshotsRepository !== null
  const historyPanel = useSnapshotHistoryPanel(
    tenantSlug,
    roadmap.id,
    hasSnapshots,
  )

  const viewPublishedLinkRef = useRef<HTMLAnchorElement>(null)
  const seeChangesLinkRef = useRef<HTMLAnchorElement>(null)
  const publishRoadmapButtonRef = useRef<HTMLButtonElement>(null)
  const publishLatestLinkRef = useRef<HTMLAnchorElement>(null)
  const snapshotsButtonRef = useRef<HTMLButtonElement>(null)

  const {
    recordTriggerVisit,
    recordSeeChangesVisit,
    recordHistoryVisit,
    recordPublishRoadmapVisit,
    recordPublishLatestVisit,
  } = useDraftSnapshotReturn({
    tenantSlug,
    roadmapId: roadmap.id,
    contentReady,
    triggerRef: viewPublishedLinkRef,
    seeChangesTriggerRef: seeChangesLinkRef,
    snapshotsTriggerRef: snapshotsButtonRef,
    publishRoadmapTriggerRef: publishRoadmapButtonRef,
    publishLatestTriggerRef: publishLatestLinkRef,
    saveTriggerRef: saveButtonRef,
    headingRef,
  })

  const latestSnapshotId = roadmap.draftStatus?.latestSnapshotId
  const askOpenLatestForPublish = (from?: HTMLElement | null) => {
    if (
      tenantSlug === null ||
      !roadmap.canPublish ||
      latestSnapshotId === undefined
    ) {
      return
    }
    recordPublishRoadmapVisit(from)
    void router.navigate(
      tenantLinks(tenantSlug).snapshot(roadmap.id, latestSnapshotId),
    )
  }

  // EPC-028: Google Sheets mode uses usePublishedState's trigger directly.
  const headerPublishedState: PublishedStateTrigger = !draftMode
    ? sheetsPublishedState
    : tenantSlug === null || roadmap.published
      ? unpublishHeaderTrigger
      : {
          publishing: true,
          available: roadmap.canPublish && latestSnapshotId !== undefined,
          pending: false,
          ask: askOpenLatestForPublish,
        }

  const activePublication = roadmap.draftStatus?.publication ?? null
  const publicationActions =
    tenantSlug !== null && activePublication !== null ? (
      <>
        {/* What the public sees against the latest draft, never private edits (STY-278 S11). */}
        {publicationState(roadmap)?.kind === "draft-ahead" &&
          latestSnapshotId !== undefined && (
            <Link
              ref={seeChangesLinkRef}
              {...tenantLinks(tenantSlug).comparison(
                roadmap.id,
                latestSnapshotId,
                activePublication.snapshotId,
              )}
              onClick={recordSeeChangesVisit}
              className={cn(actionLinkClasses, "hover:text-link-hover")}
            >
              {t("roadmaps.draftStatus.seeChanges")}
            </Link>
          )}
        <Link
          ref={viewPublishedLinkRef}
          {...tenantLinks(tenantSlug).snapshot(
            roadmap.id,
            activePublication.snapshotId,
          )}
          onClick={recordTriggerVisit}
          className={cn(actionLinkClasses, "hover:text-link-hover")}
        >
          {t("roadmaps.draftStatus.viewPublished")}
        </Link>
      </>
    ) : undefined

  const publishLatestAction =
    draftMode &&
    tenantSlug !== null &&
    roadmap.canPublish &&
    latestSnapshotId !== undefined ? (
      <Link
        ref={publishLatestLinkRef}
        {...tenantLinks(tenantSlug).snapshot(roadmap.id, latestSnapshotId)}
        onClick={recordPublishLatestVisit}
        className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
      >
        {t("roadmaps.draftStatus.publishLatest")}
      </Link>
    ) : undefined

  const historyLinkTone = roadmap.published ? "inherit" : "link"
  const historyAction = hasSnapshots ? (
    <SnapshotsButton
      ref={snapshotsButtonRef}
      variant="link"
      linkTone={historyLinkTone}
      onOpenHistory={historyPanel.open}
    />
  ) : undefined

  const selectHistorySnapshot = () => {
    recordHistoryVisit()
    historyPanel.navigateAway()
  }

  return {
    headerPublishedState,
    publicationActions,
    publishLatestAction,
    historyAction,
    publishRoadmapButtonRef,
    historyPanel,
    selectHistorySnapshot,
  }
}
