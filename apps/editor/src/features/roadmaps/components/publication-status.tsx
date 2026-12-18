import { CircleCheckIcon, FilePlusIcon } from "lucide-react"
import type { ReactNode } from "react"
import { Trans, useTranslation } from "react-i18next"

import type { RoadmapPublicationState } from "@/domain/roadmap/roadmap"

import { formatPublishedDate } from "../format-published-date"
import { NotPublishedNotice } from "./not-published-notice"

const UP_TO_DATE_COMPONENTS = {
  strong: <strong className="font-bold text-status-success-fg" />,
}

export interface PublicationStatusProps {
  /**
   * Classified publication state from `publicationState(roadmap)`. `undefined` renders
   * nothing (a published Google Sheets roadmap).
   */
  state: RoadmapPublicationState | undefined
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
 * - `undefined` (published Google Sheets roadmap): renders nothing.
 * - `"not-published"` (`3A4` or Sheets unpublished): renders `NotPublishedNotice`.
 * - `"up-to-date"` (`3A1`): renders a quiet green inline line with no box.
 * - `"draft-ahead"` (`3A2` / `3A3`): renders a calm blue left-bordered info strip
 *   matching `NotPublishedNotice`'s geometry.
 *
 * Renders without `role="status"` or `aria-live` regions so page loads never
 * double-announce while write notices (`2C2`, `2B4`) announce saves and publications.
 */
export function PublicationStatus({ state, action }: PublicationStatusProps) {
  const { t } = useTranslation()

  if (state === undefined) return null

  switch (state.kind) {
    case "not-published":
      return <NotPublishedNotice action={action} />
    case "draft-ahead": {
      const publishedDate = formatPublishedDate(state.publishedAt, t)
      return (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-l-4 border-status-info-border bg-status-info-bg py-3 pr-3 pl-4 text-status-info-fg">
          <p className="flex min-w-48 flex-1 items-start gap-2.5 text-body-xs">
            <FilePlusIcon
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0"
            />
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
    case "up-to-date": {
      const publishedDate = formatPublishedDate(state.publishedAt, t)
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
          {action}
        </div>
      )
    }
  }
}
