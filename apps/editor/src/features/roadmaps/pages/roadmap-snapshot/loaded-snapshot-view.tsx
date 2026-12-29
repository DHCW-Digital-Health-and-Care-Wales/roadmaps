import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { focusPageTarget } from "@/components/layout/main-focus"
import { resolveSnapshotStatus } from "@/domain/roadmap/roadmap-snapshot"

import { PublishVersionButton } from "../../components/publish-version-button"
import { CompareWith } from "../../comparison/compare-with"
import { PublishVersionDialog } from "../../editing/publish-version-dialog"
import { PublishVersionNotice } from "../../editing/publish-version-notice"
import { useSnapshotPublicationReview } from "../../editing/use-snapshot-publication-review"
import { formatSnapshotTime } from "../../format-snapshot-time"
import { type RefetchRoadmap } from "../../hooks/roadmap-queries"
import { comparisonLinks } from "../../navigation/workspace-links"
import { SnapshotPaper, type SnapshotContentProps } from "./snapshot-paper"

interface LoadedSnapshotViewProps extends SnapshotContentProps {
  readonly refetchRoadmap: RefetchRoadmap
  readonly onOpenHistory: (from: HTMLElement | null) => void
}

/** Arrival focus, comparison and publication on an individual saved version. */
export function LoadedSnapshotView(props: LoadedSnapshotViewProps) {
  const {
    tenantSlug,
    roadmap,
    snapshot,
    snapshotUpdatedAt,
    roadmapUpdatedAt,
    notice,
    onRefresh,
    refetchRoadmap,
    onOpenHistory,
    fetching,
  } = props
  const { t } = useTranslation()
  const bannerRef = useRef<HTMLDivElement>(null)
  const publishNoticeRef = useRef<HTMLDivElement>(null)
  const [refreshCount, setRefreshCount] = useState(0)
  useEffect(() => {
    focusPageTarget(bannerRef.current, { preventScroll: true })
  }, [snapshot.id])
  const status = resolveSnapshotStatus(snapshot, {
    currentDraftStatus: roadmap.draftStatus,
    snapshotUpdatedAt,
    roadmapUpdatedAt,
  })
  const savedTime = formatSnapshotTime(snapshot.createdAt, t)
  const publicationReview = useSnapshotPublicationReview({
    roadmap,
    snapshot,
    refreshCount,
    status,
    refetchRoadmap,
  })

  const refresh = () => {
    setRefreshCount((count) => count + 1)
    onRefresh()
  }

  const combinedNotice =
    notice !== undefined || publicationReview.notice !== null ? (
      <div className="flex flex-col gap-3">
        {notice}
        {publicationReview.notice !== null && (
          <PublishVersionNotice
            ref={publishNoticeRef}
            roadmapId={roadmap.id}
            savedTime={savedTime}
            notice={publicationReview.notice}
            onChooseAnother={onOpenHistory}
            onDismiss={publicationReview.dismissNotice}
          />
        )}
      </div>
    ) : undefined

  return (
    <>
      <SnapshotPaper
        tenantSlug={tenantSlug}
        roadmap={roadmap}
        snapshot={snapshot}
        snapshotUpdatedAt={snapshotUpdatedAt}
        roadmapUpdatedAt={roadmapUpdatedAt}
        fetching={fetching}
        onOpenHistory={onOpenHistory}
        bannerRef={bannerRef}
        onRefresh={refresh}
        notice={combinedNotice}
        actions={
          <>
            <CompareWith
              tenantSlug={tenantSlug}
              roadmap={roadmap}
              roadmapUpdatedAt={roadmapUpdatedAt}
              refetchRoadmap={refetchRoadmap}
              kept={snapshot}
              comparisonLinkTo={
                comparisonLinks(
                  tenantSlug,
                  roadmap.id,
                  snapshot.id,
                  "savedVersion",
                ).comparisonLinkTo
              }
            />

            {publicationReview.canOpen && (
              <PublishVersionButton
                savedTime={savedTime}
                pending={publicationReview.pending}
                onPublish={publicationReview.ask}
              />
            )}
          </>
        }
      />
      <PublishVersionDialog
        roadmapId={roadmap.id}
        snapshot={snapshot}
        state={publicationReview}
        notice={() => publishNoticeRef.current}
        returnTo={() => bannerRef.current}
      />
    </>
  )
}
