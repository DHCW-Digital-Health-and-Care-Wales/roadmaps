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

/** A saved version on the page behind the panel, and when it was read. */
export interface VersionOnPage {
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
  /** `null` for a version on the page that left the item alone. */
  readonly change: ItemSave["change"] | null
  readonly kind: ReturnType<typeof snapshotKind>
  readonly onPage: boolean
}

/**
 * The saves that changed an item with the versions on the page among them, newest first
 * (STY-282 S3). A version that left the item alone waits until the saves on both sides of
 * it are loaded, so no save is ever added above it.
 */
export function historyEntries(
  { saves, complete, readAt }: LoadedSaves,
  versionsOnPage: readonly VersionOnPage[],
  roadmap: RoadmapRead,
): HistoryEntry[] {
  const listed = new Set(saves.map(({ snapshot }) => snapshot.id))
  const oldest = saves.at(-1)?.snapshot.revision ?? Infinity
  const untouched = versionsOnPage.filter(
    ({ snapshot }) =>
      !listed.has(snapshot.id) && (complete || snapshot.revision > oldest),
  )
  const versions = [
    ...saves.map((save) => ({ ...save, readAt })),
    ...untouched.map((version) => ({ ...version, change: null })),
  ]
    .toSorted((left, right) => right.snapshot.revision - left.snapshot.revision)
    .map(({ snapshot, change, readAt: at }) => ({
      snapshot,
      change,
      known: versionAsRead(snapshot, at, roadmap),
    }))
  const all = versions.map(({ known }) => known)
  const onPage = new Set(versionsOnPage.map(({ snapshot }) => snapshot.id))
  return versions.map(({ snapshot, change, known }) => ({
    snapshot,
    change,
    kind: kindBeside(known, ...all),
    onPage: onPage.has(snapshot.id),
  }))
}
