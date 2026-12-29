import type { MouseEvent } from "react"
import { useTranslation } from "react-i18next"

import {
  snapshotKind,
  type ReconciledSnapshotRow,
  type RoadmapSnapshotMetadata,
} from "@/domain/roadmap/roadmap-snapshot"

import type { SnapshotTimePrecision } from "../format-snapshot-time"
import { formatTimestampDate } from "../format-timestamp-date"
import {
  type ComparisonLinkTo,
  tenantLinks,
} from "../navigation/workspace-links"
import { SavedVersionEntry } from "./saved-version-entry"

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
  const mark = isViewing
    ? t(
        comparisonLinkTo
          ? "roadmaps.snapshots.history.markers.kept"
          : "roadmaps.snapshots.history.markers.viewing",
      )
    : undefined
  const link = {
    to:
      comparisonLinkTo?.(row.id) ??
      tenantLinks(tenantSlug).snapshot(roadmapId, row.id),
    suffix: t(
      comparisonLinkTo
        ? "roadmaps.snapshots.history.compareVersionSuffix"
        : "roadmaps.snapshots.history.openVersionSuffix",
    ),
  }

  return (
    <SavedVersionEntry
      version={row}
      precision={precision}
      kind={snapshotKind(effective)}
      mark={mark}
      link={isViewing ? null : link}
      dateRef={(node) => {
        onAttachNode(row.id, isViewing, node)
      }}
      onSelect={(event) => {
        onSelect(event, row.id)
      }}
      lastPublishedDate={
        effective.lastPublishedAt
          ? formatTimestampDate(effective.lastPublishedAt, t)
          : undefined
      }
    />
  )
}
