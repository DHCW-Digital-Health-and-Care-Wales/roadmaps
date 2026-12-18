import { CircleCheckIcon, FilePlusIcon } from "lucide-react"
import type { ReactNode } from "react"
import { Trans, useTranslation } from "react-i18next"

import type { RoadmapDraftStatus } from "@/domain/roadmap/roadmap"

import { formatPublishedDate } from "../format-published-date"
import { NotPublishedNotice } from "./not-published-notice"

export interface PublicationStatusProps {
  /**
   * Whether the roadmap is published (used when `draftStatus` is omitted, i.e. Google
   * Sheets mode).
   */
  published: boolean
  /**
   * API-mode shared-draft and active-publication snapshot status (STY-222, STY-228).
   * When omitted (Google Sheets mode), only `NotPublishedNotice` renders while
   * `!published`.
   */
  draftStatus?: RoadmapDraftStatus | undefined
  /**
   * Trailing control(s) inside the status slot: `"Publish roadmap"` in
   * `NotPublishedNotice` when unpublished and `canPublish`, or reserved Pass 2 actions
   * (`View published version`, `Snapshots`, `Publish latest` in STY-229 / STY-188 /
   * STY-218) when published.
   */
  action?: ReactNode
}

/**
 * Unified Design `3A` draft-and-publication status slot directly under `Assigned leads`
 * inside `RoadmapHeader`'s `detailsBlock` (`LEFT_OUT` when stuck; STY-228 S2, STY-217
 * D5–D6).
 *
 * - Google Sheets mode (`draftStatus === undefined`): renders `NotPublishedNotice` when
 *   `!published`, and nothing when published.
 * - API mode (`draftStatus` present):
 *   - `3A4` unpublished (`publication === null`): renders `NotPublishedNotice`.
 *   - `3A1` published & up to date (`!hasUnpublishedChanges`): renders a quiet green
 *     inline line with no box.
 *   - `3A2` / `3A3` published with unpublished shared-draft changes
 *     (`hasUnpublishedChanges`): renders a calm blue left-bordered info strip matching
 *     `NotPublishedNotice`'s geometry.
 *
 * Renders without `role="status"` or `aria-live` regions so page loads never
 * double-announce while write notices (`2C2`, `2B4`) announce saves and publications.
 */
export function PublicationStatus({
  published,
  draftStatus,
  action,
}: PublicationStatusProps) {
  const { t } = useTranslation()

  if (!published) {
    return <NotPublishedNotice action={action} />
  }

  if (draftStatus === undefined) {
    return null
  }

  if (draftStatus.publication === null) {
    return <NotPublishedNotice action={action} />
  }

  const publishedDate = formatPublishedDate(
    draftStatus.publication.publishedAt,
    t,
  )

  if (draftStatus.hasUnpublishedChanges) {
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-l-4 border-status-info-border bg-status-info-bg py-3 pr-3 pl-4 text-status-info-fg">
        <p className="flex min-w-48 flex-1 items-start gap-2.5 text-body-xs">
          <FilePlusIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>
            <strong>{t("roadmaps.draftStatus.unpublishedChanges")}</strong>
            <br />
            {publishedDate !== undefined
              ? t("roadmaps.draftStatus.unpublishedChangesNote", {
                  date: publishedDate,
                })
              : t("roadmaps.draftStatus.unpublishedChangesNoteFallback")}
          </span>
        </p>
        {action}
      </div>
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <p className="flex min-w-48 flex-1 items-start gap-2 text-body-xs text-muted-foreground">
        <CircleCheckIcon
          aria-hidden="true"
          className="mt-0.5 size-4 shrink-0 text-status-success-fg"
        />
        <span>
          {publishedDate !== undefined ? (
            <Trans
              i18nKey="roadmaps.draftStatus.published"
              values={{ date: publishedDate }}
              components={{
                strong: <strong className="font-bold text-status-success-fg" />,
              }}
            />
          ) : (
            <Trans
              i18nKey="roadmaps.draftStatus.publishedFallback"
              components={{
                strong: <strong className="font-bold text-status-success-fg" />,
              }}
            />
          )}
        </span>
      </p>
      {action}
    </div>
  )
}
