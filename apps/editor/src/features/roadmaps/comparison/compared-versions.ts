import type { TFunction } from "i18next"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  resolveSnapshotStatus,
  type RoadmapSnapshotDetail,
  snapshotKind,
} from "@/domain/roadmap/roadmap-snapshot"

import {
  formatSnapshotTime,
  snapshotTimePrecisions,
} from "../format-snapshot-time"
import { formatTimestampDate } from "../format-timestamp-date"
import { snapshotBannerFacts } from "../snapshot-banner-facts"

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

interface RoadmapRead {
  readonly data?: Roadmap | null | undefined
  readonly dataUpdatedAt: number
}

/** Says when, by whom and why each of two versions was saved, told apart from the other. */
export function comparedVersions(
  versions: readonly [VersionToCompare, VersionToCompare],
  roadmap: RoadmapRead,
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
  const describe = (
    version: VersionToCompare,
    rival: VersionToCompare,
  ): ComparedVersion => {
    const { id, createdAt } = version.snapshot
    const savedTime =
      formatSnapshotTime(createdAt, t, precisions.get(id)) ?? createdAt
    const { author, note } = snapshotBannerFacts(version.snapshot, t)
    return {
      createdAt,
      savedTime,
      savedDay: oneDay ? savedTime : (dayOf(version) ?? savedTime),
      kind: kindBeside(version, rival, roadmap),
      author,
      note,
    }
  }
  return [describe(one, other), describe(other, one)]
}

/**
 * Which `version` is, as far as was known when it was read. Only one version is published
 * and one the latest draft, so where `rival` was read later and says it is, it is.
 */
function kindBeside(
  version: VersionToCompare,
  rival: VersionToCompare,
  roadmap: RoadmapRead,
): ComparedVersion["kind"] {
  const statusOf = ({ snapshot, query }: VersionToCompare) =>
    resolveSnapshotStatus(snapshot, {
      currentDraftStatus: roadmap.data?.draftStatus,
      snapshotUpdatedAt: query.dataUpdatedAt,
      roadmapUpdatedAt: roadmap.dataUpdatedAt,
    })
  const status = statusOf(version)
  const later =
    rival.snapshot.id !== version.snapshot.id &&
    rival.query.dataUpdatedAt > version.query.dataUpdatedAt
      ? statusOf(rival)
      : null
  return snapshotKind({
    isPublished: status.isPublished && !later?.isPublished,
    isLatestDraft: status.isLatestDraft && !later?.isLatestDraft,
  })
}
