import type { TFunction } from "i18next"

import type { RoadmapSnapshotMetadata } from "@/domain/roadmap/roadmap-snapshot"

import { formatTimestampDate } from "./format-timestamp-date"
import { formatSnapshotAuthor } from "./format-snapshot-author"
import { formatSnapshotTime } from "./format-snapshot-time"

export interface SnapshotBannerFacts {
  readonly savedTime: string | undefined
  readonly author: string
  readonly lastPublishedDate: string | undefined
  readonly note: string | null
}

/** Shared display formatting for snapshot banners (`FramedPaperSnapshot`, `PublishVersionDialog`). */
export function snapshotBannerFacts(
  snapshot: Pick<
    RoadmapSnapshotMetadata,
    "createdAt" | "author" | "lastPublishedAt" | "note"
  >,
  t: TFunction,
): SnapshotBannerFacts {
  return {
    savedTime: formatSnapshotTime(snapshot.createdAt, t),
    author: formatSnapshotAuthor(snapshot.author, t),
    lastPublishedDate: snapshot.lastPublishedAt
      ? formatTimestampDate(snapshot.lastPublishedAt, t)
      : undefined,
    note: snapshot.note?.trim() ? snapshot.note : null,
  }
}
