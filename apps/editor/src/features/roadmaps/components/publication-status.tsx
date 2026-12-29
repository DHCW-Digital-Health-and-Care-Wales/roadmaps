import { CircleCheckIcon, FilePlusIcon } from "lucide-react"
import type { ReactNode } from "react"
import { Trans, useTranslation } from "react-i18next"

import type { RoadmapPublicationState } from "@/domain/roadmap/roadmap"

import { formatTimestampDate } from "../format-timestamp-date"
import { NotPublishedNotice } from "./not-published-notice"
import { StatusStrip } from "./status-strip"

const UP_TO_DATE_COMPONENTS = {
  strong: <strong className="font-bold text-status-success-fg" />,
}

const DRAFT_AHEAD_KEYS = {
  sharedOnly: {
    title: "roadmaps.draftStatus.unpublishedChanges",
    note: "roadmaps.draftStatus.unpublishedChangesNote",
    fallback: "roadmaps.draftStatus.unpublishedChangesNoteFallback",
  },
  withPrivate: {
    title: "roadmaps.draftStatus.unpublishedChangesWithPrivate",
    note: "roadmaps.draftStatus.unpublishedChangesWithPrivateNote",
    fallback: "roadmaps.draftStatus.unpublishedChangesWithPrivateNoteFallback",
  },
} as const

export interface PublicationStatusProps {
  /**
   * Classified publication status from `publicationState(roadmap)`. `undefined` renders
   * nothing (a published Google Sheets roadmap).
   */
  status: RoadmapPublicationState | undefined
  /**
   * True when the signed-in editor currently has private edits overlaid on the roadmap
   * page (`draftMode && countChanges(changes) > 0`; STY-249 D3). Affects only
   * `"draft-ahead"` (`3A2`); `"up-to-date"` (`3A1`) and `"not-published"` (`3A4`) stay
   * unchanged (`STY-249` D2).
   */
  hasPrivateEdits?: boolean | undefined
  canPublish?: boolean
  /** Published links, draft review or the Sheets publication button. */
  action?: ReactNode
}

/**
 * Unified Design `3A` draft-and-publication status slot directly under `Assigned leads`
 * inside `RoadmapHeader`'s `detailsBlock` (`LEFT_OUT` when stuck; STY-228 S2, STY-217
 * D5–D6).
 *
 * - `undefined` (published Google Sheets roadmap): renders nothing.
 * - `"not-published"` (`3A4` or Sheets unpublished): renders `NotPublishedNotice`.
 * - `"up-to-date"` (`3A1`): renders a quiet green inline line with no box.
 * - `"draft-ahead"` (`3A2` / `3A3`): renders a calm blue left-bordered info strip
 *   sharing `StatusStrip`'s geometry with `NotPublishedNotice`.
 *
 * Renders without `role="status"` or `aria-live` regions so page loads never
 * double-announce while write notices (`2C2`, `2B4`) announce saves and publications.
 */
export function PublicationStatus({
  status,
  hasPrivateEdits = false,
  canPublish = false,
  action,
}: PublicationStatusProps) {
  const { t } = useTranslation()

  if (status === undefined) return null

  switch (status.kind) {
    case "not-published":
      return <NotPublishedNotice action={action} />
    case "draft-ahead": {
      const publishedDate = formatTimestampDate(status.publishedAt, t)
      const keys = hasPrivateEdits
        ? DRAFT_AHEAD_KEYS.withPrivate
        : DRAFT_AHEAD_KEYS.sharedOnly
      return (
        <StatusStrip
          tone="info"
          icon={
            <FilePlusIcon
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0"
            />
          }
          title={t(keys.title)}
          note={
            <>
              <span>
                {publishedDate !== undefined
                  ? t(keys.note, { date: publishedDate })
                  : t(keys.fallback)}
              </span>
              {hasPrivateEdits && (
                <>
                  {" "}
                  <span>{t("roadmaps.draftStatus.privateExcluded")}</span>
                </>
              )}
              {canPublish && (
                <>
                  {" "}
                  <span>{t("roadmaps.draftStatus.publishAfterReview")}</span>
                </>
              )}
            </>
          }
          action={action}
        />
      )
    }
    case "up-to-date": {
      const publishedDate = formatTimestampDate(status.publishedAt, t)
      return (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="flex min-w-48 flex-1 items-start gap-2 text-body-xs text-muted-foreground">
            <CircleCheckIcon
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-status-success-fg"
            />
            <span>
              <Trans
                i18nKey={
                  publishedDate !== undefined
                    ? "roadmaps.draftStatus.published"
                    : "roadmaps.draftStatus.publishedFallback"
                }
                values={
                  publishedDate !== undefined
                    ? { date: publishedDate }
                    : undefined
                }
                components={UP_TO_DATE_COMPONENTS}
              />
            </span>
          </p>
          {action !== undefined && action !== null && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-link">
              {action}
            </div>
          )}
        </div>
      )
    }
  }
}
