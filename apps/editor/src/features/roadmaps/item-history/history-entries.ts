import type { ItemSave } from "@/domain/roadmap/item-history"
import type {
  RoadmapSnapshotMetadata,
  snapshotKind,
} from "@/domain/roadmap/roadmap-snapshot"

import {
  kindBeside,
  type RoadmapRead,
  versionAsRead,
} from "../comparison/version-kinds"

/** The version the page behind the panel shows, and when it was read. */
export interface ViewedVersion {
  readonly snapshot: RoadmapSnapshotMetadata
  readonly readAt: number
}

/** The saves loaded so far, newest first. */
export interface LoadedSaves {
  readonly saves: readonly ItemSave[]
  /** Whether no older save is left to load. */
  readonly complete: boolean
  readonly readAt: number
}

export interface HistoryEntry {
  readonly snapshot: RoadmapSnapshotMetadata
  /** `null` for the version on the page where it left the item alone. */
  readonly change: ItemSave["change"] | null
  readonly kind: ReturnType<typeof snapshotKind>
  readonly isViewing: boolean
}

/**
 * The saves that changed an item with the version on the page among them, newest first
 * (STY-282 S3). Where that version left the item alone it waits until the saves on both
 * sides of it are loaded, so no save is ever added above it.
 */
export function historyEntries(
  { saves, complete, readAt }: LoadedSaves,
  viewing: ViewedVersion,
  roadmap: RoadmapRead,
): HistoryEntry[] {
  const { id, revision } = viewing.snapshot
  const oldest = saves.at(-1)?.snapshot.revision ?? Infinity
  const isListed = saves.some(({ snapshot }) => snapshot.id === id)
  const waits = !complete && revision < oldest
  const versions = [
    ...saves.map((save) => ({ ...save, readAt })),
    ...(isListed || waits ? [] : [{ ...viewing, change: null }]),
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
    isViewing: snapshot.id === id,
  }))
}
