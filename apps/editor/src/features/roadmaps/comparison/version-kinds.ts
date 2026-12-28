import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  type EffectiveSnapshotStatus,
  resolveSnapshotStatus,
  type RoadmapSnapshotMetadata,
  snapshotKind,
} from "@/domain/roadmap/roadmap-snapshot"

/** A roadmap as its query holds it: what it says of its versions, and when it was read. */
export interface RoadmapRead {
  readonly data?: Pick<Roadmap, "draftStatus"> | null | undefined
  readonly dataUpdatedAt: number
}

/** What is known of whether a version is the published one or the latest draft. */
interface KnownVersion extends Pick<
  EffectiveSnapshotStatus,
  "isPublished" | "isLatestDraft"
> {
  readonly id: string
  readonly revision: number | undefined
  /** When the version itself was read, or 0 if it wasn't. */
  readonly readAt: number
}

/** A version that was read, as it says itself or as a roadmap read since does. */
export function versionAsRead(
  snapshot: RoadmapSnapshotMetadata,
  readAt: number,
  roadmap: RoadmapRead,
): KnownVersion {
  const { isPublished, isLatestDraft } = resolveSnapshotStatus(snapshot, {
    currentDraftStatus: roadmap.data?.draftStatus,
    snapshotUpdatedAt: readAt,
    roadmapUpdatedAt: roadmap.dataUpdatedAt,
  })
  const { id, revision } = snapshot
  return { id, revision, readAt, isPublished, isLatestDraft }
}

/** A version that couldn't be read, as its roadmap says. */
export function versionUnread(
  id: string,
  revision: number | undefined,
  { draftStatus }: Pick<Roadmap, "draftStatus">,
): KnownVersion {
  return {
    id,
    revision,
    readAt: 0,
    isPublished: draftStatus?.publication?.snapshotId === id,
    isLatestDraft: draftStatus?.latestSnapshotId === id,
  }
}

/**
 * Which `version` is, beside the `other` it is compared with. The two are read apart, so
 * both can say they are the published one, or the latest draft: the later read is right,
 * and no version is the latest draft once a newer one is saved.
 */
export function kindBeside(
  version: KnownVersion,
  other: KnownVersion,
): ReturnType<typeof snapshotKind> {
  if (version.id === other.id) return snapshotKind(version)
  const later = other.readAt > version.readAt
  const superseded =
    version.revision !== undefined &&
    other.revision !== undefined &&
    other.revision > version.revision
  return snapshotKind({
    isPublished: version.isPublished && !(later && other.isPublished),
    isLatestDraft:
      version.isLatestDraft && !superseded && !(later && other.isLatestDraft),
  })
}
