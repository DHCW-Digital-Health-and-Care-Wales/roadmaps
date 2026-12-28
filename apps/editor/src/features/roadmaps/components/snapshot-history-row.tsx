import { Link } from "@tanstack/react-router"
import type { MouseEvent } from "react"
import { useTranslation } from "react-i18next"

import { actionLinkClasses } from "@/components/layout/text-link-classes"
import { Badge } from "@/components/ui/badge"
import {
  snapshotKind,
  type ReconciledSnapshotRow,
  type RoadmapSnapshotMetadata,
} from "@/domain/roadmap/roadmap-snapshot"
import { cn } from "@/lib/utils"

import { formatTimestampDate } from "../format-timestamp-date"
import { formatSnapshotAuthor } from "../format-snapshot-author"
import {
  formatSnapshotTime,
  type SnapshotTimePrecision,
} from "../format-snapshot-time"
import {
  type ComparisonLinkTo,
  tenantLinks,
} from "../navigation/workspace-links"

export interface SnapshotHistoryRowProps {
  tenantSlug: string
  roadmapId: string
  row: RoadmapSnapshotMetadata
  precision: SnapshotTimePrecision
  effective: ReconciledSnapshotRow
  /** The version behind the panel: open there, or kept for a comparison. */
  isViewing: boolean
  /** Compares the row's version with the one kept, rather than opens it (STY-286 S10). */
  comparisonLinkTo?: ComparisonLinkTo | undefined
  onAttachNode: (
    rowId: string,
    isViewing: boolean,
    node: HTMLElement | null,
  ) => void
  onSelect: (event: MouseEvent, rowId: string) => void
}

/**
 * One snapshot entry inside `SnapshotHistoryPanel` (`STY-188` S1, S7, D2, D12; `STY-250`
 * D3): local save time (expanding precision on ties, never contiguous version numbers),
 * localised author, reconciled **Published** / **Latest draft** (omitted whenever
 * `effective.isPublished` is true) / **Viewing** (or **Already chosen**) markers, optional
 * **Last published** date, and wrapped save note in its original language.
 */
export function SnapshotHistoryRow({
  tenantSlug,
  roadmapId,
  row,
  precision,
  effective,
  isViewing,
  comparisonLinkTo,
  onAttachNode,
  onSelect,
}: SnapshotHistoryRowProps) {
  const { t } = useTranslation()
  const link =
    comparisonLinkTo?.(row.id) ??
    tenantLinks(tenantSlug).snapshot(roadmapId, row.id)
  const savedTime =
    formatSnapshotTime(row.createdAt, t, precision) ?? row.createdAt
  const author = formatSnapshotAuthor(row.author, t)
  const lastPublishedDate = effective.lastPublishedAt
    ? formatTimestampDate(effective.lastPublishedAt, t)
    : undefined
  const note = row.note?.trim() ? row.note : null
  const kind = snapshotKind(effective)
  const showLatestDraft = kind === "latestDraft"
  const showPublished = kind === "published"

  return (
    <li
      data-slot={isViewing ? "snapshot-row-viewing" : "snapshot-row"}
      className={cn(
        "flex flex-col gap-1.5 border-b border-border py-3",
        isViewing && "-mx-2 border-l-4 border-l-input bg-muted px-3",
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
        <div className="flex min-w-0 flex-col gap-0.5">
          {isViewing ? (
            <strong
              ref={(node) => {
                onAttachNode(row.id, true, node)
              }}
              tabIndex={-1}
              aria-current="true"
              className="inline-flex min-h-8 w-fit items-center font-mono text-body-xs font-bold text-foreground tabular-nums outline-none focus-visible:focus-ring"
            >
              <time dateTime={row.createdAt}>{savedTime}</time>
            </strong>
          ) : (
            <Link
              ref={(node) => {
                onAttachNode(row.id, false, node)
              }}
              {...link}
              onClick={(event) => {
                onSelect(event, row.id)
              }}
              className={cn(
                actionLinkClasses,
                "w-fit font-mono text-link tabular-nums hover:text-link-hover",
              )}
            >
              <time dateTime={row.createdAt}>{savedTime}</time>{" "}
              <span className="sr-only">
                {t(
                  comparisonLinkTo
                    ? "roadmaps.snapshots.history.compareVersionSuffix"
                    : "roadmaps.snapshots.history.openVersionSuffix",
                )}
              </span>
            </Link>
          )}
          <span className="text-body-xs text-muted-foreground">{author}</span>
        </div>
        {(showLatestDraft || showPublished || isViewing) && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {showLatestDraft && (
              <Badge variant="info">
                {t("roadmaps.snapshots.history.markers.latestDraft")}
              </Badge>
            )}
            {showPublished && (
              <Badge variant="success">
                {t("roadmaps.snapshots.history.markers.published")}
              </Badge>
            )}
            {isViewing && (
              <Badge variant="neutral">
                {t(
                  comparisonLinkTo
                    ? "roadmaps.snapshots.history.markers.kept"
                    : "roadmaps.snapshots.history.markers.viewing",
                )}
              </Badge>
            )}
          </div>
        )}
      </div>

      {lastPublishedDate !== undefined && (
        <p className="text-body-xs text-muted-foreground">
          {t("roadmaps.snapshots.lastPublished", {
            date: lastPublishedDate,
          })}
        </p>
      )}

      {note !== null && (
        <p className="text-body-xs wrap-anywhere whitespace-pre-line text-foreground">
          {note}
        </p>
      )}
    </li>
  )
}
