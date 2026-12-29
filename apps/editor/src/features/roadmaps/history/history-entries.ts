import type {
  RoadmapSnapshotMetadata,
  snapshotKind,
} from "@/domain/roadmap/roadmap-snapshot"
import type { Save } from "@/domain/roadmap/save-history"

import {
  kindBeside,
  type RoadmapRead,
  versionAsRead,
} from "../comparison/version-kinds"

/** A version the page behind the panel shows, when it was read, and what marks it. */
export interface ShownVersion {
  readonly snapshot: RoadmapSnapshotMetadata
  readonly readAt: number
  /** **Viewing**, or which end of a comparison it is. */
  readonly mark: "viewing" | "comparingFrom" | "comparingTo"
}

/** The saves loaded so far, newest first. */
export interface LoadedSaves {
  readonly saves: readonly Save[]
  /** Whether no older save is left to load. */
  readonly complete: boolean
  readonly readAt: number
}

export interface HistoryEntry {
  readonly snapshot: RoadmapSnapshotMetadata
  /** `null` for a version on the page that left the item, or the details, alone. */
  readonly change: Save["change"] | null
  readonly kind: ReturnType<typeof snapshotKind>
  /** Which version on the page it is, if it is one. */
  readonly mark: ShownVersion["mark"] | undefined
}

/**
 * The saves in a history with the versions on the page among them, newest first (STY-282
 * S3). One of those that changed nothing here waits until the saves on both sides of it
 * are loaded, so no save is ever added above it.
 */
export function historyEntries(
  { saves, complete, readAt }: LoadedSaves,
  shown: readonly ShownVersion[],
  roadmap: RoadmapRead,
): HistoryEntry[] {
  const oldest = saves.at(-1)?.snapshot.revision ?? Infinity
  const listed = new Set(saves.map(({ snapshot }) => snapshot.id))
  const marks = new Map(shown.map(({ snapshot, mark }) => [snapshot.id, mark]))
  const placed = shown.filter(
    ({ snapshot: { id, revision } }) =>
      !listed.has(id) && (complete || revision > oldest),
  )
  const versions = [
    ...saves.map((save) => ({ ...save, readAt })),
    ...placed.map((version) => ({ ...version, change: null })),
  ]
    .toSorted((left, right) => right.snapshot.revision - left.snapshot.revision)
    .map(({ snapshot, change, readAt: at }) => ({
      snapshot,
      change,
      known: versionAsRead(snapshot, at, roadmap),
    }))
  const all = versions.map(({ known }) => known)
  return versions.map(({ snapshot, change, known }) => ({
    snapshot,
    change,
    kind: kindBeside(known, ...all),
    mark: marks.get(snapshot.id),
  }))
}
