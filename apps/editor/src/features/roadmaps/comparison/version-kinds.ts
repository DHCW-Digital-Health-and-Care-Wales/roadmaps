import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  reconcileSnapshotRow,
  type ReconciledSnapshotRow,
  type RoadmapSnapshotMetadata,
  snapshotKind,
} from "@/domain/roadmap/roadmap-snapshot"

/** A roadmap as its query holds it: what it says of its versions, and when it was read. */
export interface RoadmapRead {
  readonly data?: Pick<Roadmap, "draftStatus"> | null | undefined
  readonly dataUpdatedAt: number
}

/** What is known of whether a version is the published one or the latest draft. */
interface KnownVersion extends ReconciledSnapshotRow {
  readonly id: string
  readonly revision: number | undefined
}

/** A version that was read, as it says itself or as a roadmap read since does. */
export function versionAsRead(
  snapshot: RoadmapSnapshotMetadata,
  readAt: number,
  roadmap: RoadmapRead,
): KnownVersion {
  return {
    id: snapshot.id,
    revision: snapshot.revision,
    ...reconcileSnapshotRow(snapshot, {
      currentDraftStatus: roadmap.data?.draftStatus,
      snapshotUpdatedAt: readAt,
      roadmapUpdatedAt: roadmap.dataUpdatedAt,
    }),
  }
}

/** A version that couldn't be read, as its roadmap says. */
export function versionUnread(
  id: string,
  revision: number | undefined,
  { draftStatus }: Pick<Roadmap, "draftStatus">,
): KnownVersion {
  const publication = draftStatus?.publication
  const isPublished = publication?.snapshotId === id
  return {
    id,
    revision,
    isPublished,
    isLatestDraft: draftStatus?.latestSnapshotId === id,
    lastPublishedAt: isPublished ? publication.publishedAt : null,
  }
}

/**
 * Which `version` is, beside the `others` it is shown with. They may be read apart, so more
 * than one can say it is the published one, or the latest draft. The one published last is
 * the published one, and no version is the latest draft once a newer one is saved.
 */
export function kindBeside(
  version: KnownVersion,
  ...others: readonly KnownVersion[]
): ReturnType<typeof snapshotKind> {
  const rivals = others.filter(({ id }) => id !== version.id)
  const publishedSince = rivals.some(
    (other) => other.isPublished && publishedAt(other) > publishedAt(version),
  )
  // Of two that say so, one of unknown age is as its roadmap was read, before the other.
  const savedSince = rivals.some((other) =>
    version.revision === undefined
      ? other.isLatestDraft
      : other.revision !== undefined && other.revision > version.revision,
  )
  return snapshotKind({
    isPublished: version.isPublished && !publishedSince,
    isLatestDraft: version.isLatestDraft && !savedSince,
  })
}

function publishedAt({ lastPublishedAt }: KnownVersion): number {
  return lastPublishedAt === null ? 0 : Date.parse(lastPublishedAt)
}
