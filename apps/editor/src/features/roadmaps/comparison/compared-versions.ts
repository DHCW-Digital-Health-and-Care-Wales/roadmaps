import type { TFunction } from "i18next"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  resolveSnapshotStatus,
  type RoadmapSnapshotDetail,
  snapshotKind,
} from "@/domain/roadmap/roadmap-snapshot"

import { formatSnapshotAuthor } from "../format-snapshot-author"
import {
  formatSnapshotTime,
  snapshotTimePrecisions,
} from "../format-snapshot-time"
import { formatTimestampDate } from "../format-timestamp-date"

/** One of the two versions compared, in the words that say which it is (STY-278 S2). */
export interface ComparedVersion {
  readonly createdAt: string
  /** When it was saved, to the minute, or closer where the two are saved in the same one. */
  readonly savedTime: string
  /** The day it was saved, with the time too where both were saved that day. */
  readonly savedDay: string
  readonly kind: ReturnType<typeof snapshotKind>
  readonly author: string
  readonly note: string | null
}

/** A version and when it was read, as its query holds them. */
interface VersionToCompare {
  readonly snapshot: RoadmapSnapshotDetail
  readonly query: { readonly dataUpdatedAt: number }
}

/** Says when, by whom and why each of two versions was saved, told apart from the other. */
export function comparedVersions(
  versions: readonly [VersionToCompare, VersionToCompare],
  roadmap: {
    readonly data?: Roadmap | null | undefined
    readonly dataUpdatedAt: number
  },
  t: TFunction,
): [ComparedVersion, ComparedVersion] {
  const [one, other] = versions
  // A version compared with itself needs no closer a time than it has alone.
  const precisions = snapshotTimePrecisions(
    one.snapshot.id === other.snapshot.id
      ? [one.snapshot]
      : [one.snapshot, other.snapshot],
  )
  const dayOf = ({ snapshot }: VersionToCompare) =>
    formatTimestampDate(snapshot.createdAt, t)
  const oneDay = dayOf(one) === dayOf(other)
  const describe = (version: VersionToCompare): ComparedVersion => {
    const { id, createdAt, author, note } = version.snapshot
    const savedTime =
      formatSnapshotTime(createdAt, t, precisions.get(id)) ?? createdAt
    return {
      createdAt,
      savedTime,
      savedDay: oneDay ? savedTime : (dayOf(version) ?? savedTime),
      kind: snapshotKind(
        resolveSnapshotStatus(version.snapshot, {
          currentDraftStatus: roadmap.data?.draftStatus,
          snapshotUpdatedAt: version.query.dataUpdatedAt,
          roadmapUpdatedAt: roadmap.dataUpdatedAt,
        }),
      ),
      author: formatSnapshotAuthor(author, t),
      note: note?.trim() ? note : null,
    }
  }
  return [describe(one), describe(other)]
}
