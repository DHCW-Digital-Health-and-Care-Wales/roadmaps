import { Link } from "@tanstack/react-router"
import { ArrowLeftIcon, HistoryIcon } from "lucide-react"
import type { RefObject } from "react"
import { useTranslation } from "react-i18next"

import { actionLinkClasses } from "@/components/layout/text-link-classes"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type {
  EffectiveSnapshotStatus,
  RoadmapSnapshotDetail,
} from "@/domain/roadmap/roadmap-snapshot"
import { cn } from "@/lib/utils"

import { useCopySnapshotLink } from "../hooks/use-copy-snapshot-link"
import { useWorkspaceLinks } from "../navigation/workspace-links"
import { snapshotBannerFacts } from "../snapshot-banner-facts"
import {
  CopySnapshotLinkButton,
  CopySnapshotLinkStatus,
} from "./copy-snapshot-link"

export interface LatestDraftSnapshotBannerProps {
  roadmapId: string
  snapshot: RoadmapSnapshotDetail
  status: EffectiveSnapshotStatus
  bannerRef: RefObject<HTMLDivElement | null>
  /** Reopens the `Snapshots` history panel from this read-only banner (`STY-188` D6, D17). */
  onOpenHistory?: ((from: HTMLElement | null) => void) | undefined
}

/**
 * Calm read-only banner for inspecting the snapshot that is the latest shared draft
 * (`STY-188` D7, `STY-229` S2): keeps the latest draft's plain read-only appearance
 * rather than framed paper, showing **Latest draft** (and **Published version** when
 * both apply), **View only**, save time, author, optional save note, **Back to shared
 * draft**, and **Copy link**.
 */
export function LatestDraftSnapshotBanner({
  roadmapId,
  snapshot,
  status,
  bannerRef,
  onOpenHistory,
}: LatestDraftSnapshotBannerProps) {
  const { t } = useTranslation()
  const links = useWorkspaceLinks()
  const copyLink = useCopySnapshotLink()

  const { savedTime, author, lastPublishedDate, note } = snapshotBannerFacts(
    snapshot,
    t,
  )

  return (
    <div
      ref={bannerRef}
      data-slot="latest-draft-snapshot-banner"
      role="region"
      aria-label={t("roadmaps.snapshots.kind.latestDraft")}
      tabIndex={-1}
      className="flex flex-col gap-3 border-l-4 border-input bg-muted px-4 py-3.5 outline-none focus-visible:focus-ring sm:px-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Link
          {...links.roadmap(roadmapId)}
          className={cn(actionLinkClasses, "text-link hover:text-link-hover")}
        >
          <ArrowLeftIcon aria-hidden="true" className="size-4 shrink-0" />
          {t("roadmaps.snapshots.backToDraft")}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenHistory !== undefined && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              aria-haspopup="dialog"
              onClick={(event) => {
                onOpenHistory(event.currentTarget)
              }}
            >
              <HistoryIcon data-icon="inline-start" aria-hidden="true" />
              {t("roadmaps.snapshots.history.trigger")}
            </Button>
          )}
          <CopySnapshotLinkButton
            variant="secondary"
            copied={copyLink.feedback?.kind === "copied"}
            onCopy={copyLink.copy}
          />
        </div>
      </div>

      <CopySnapshotLinkStatus
        feedback={copyLink.feedback}
        message={copyLink.message}
        className="text-foreground"
      />

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <Badge variant="neutral">{t("roadmaps.snapshots.viewOnlyBadge")}</Badge>
        <Badge variant="info">{t("roadmaps.snapshots.kind.latestDraft")}</Badge>
        {status.isPublished && (
          <Badge variant="success">
            {t("roadmaps.snapshots.kind.published")}
          </Badge>
        )}
        {savedTime !== undefined && (
          <time
            dateTime={snapshot.createdAt}
            className="font-mono text-body-xs font-bold text-foreground tabular-nums"
          >
            {savedTime}
          </time>
        )}
        <span className="text-body-xs text-muted-foreground">
          {t("roadmaps.snapshots.savedBy", { author })}
        </span>
      </div>

      {lastPublishedDate !== undefined && (
        <p className="text-body-xs text-muted-foreground">
          {t("roadmaps.snapshots.lastPublished", { date: lastPublishedDate })}
        </p>
      )}

      {note !== null && (
        <p className="text-body-xs wrap-anywhere whitespace-pre-line text-foreground sm:text-body">
          {note}
        </p>
      )}

      {"snapshot" in links && status.otherPublishedSnapshotId !== null && (
        <Link
          {...links.snapshot(roadmapId, status.otherPublishedSnapshotId)}
          className={cn(
            actionLinkClasses,
            "w-fit text-link hover:text-link-hover",
          )}
        >
          {t("roadmaps.draftStatus.viewPublished")}
        </Link>
      )}
    </div>
  )
}
