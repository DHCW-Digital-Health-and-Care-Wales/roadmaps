import type { RoadmapSnapshotMetadata } from "@/domain/roadmap/roadmap-snapshot"

/** A version **Compare with…** offers by name, and why (STY-286 S1). */
export interface ComparisonOffer {
  readonly reason: "before" | "published" | "latestDraft"
  readonly version: RoadmapSnapshotMetadata
  /** Whether it is what the public sees now, whatever the reason it is offered for. */
  readonly isPublic: boolean
}

/** What was read of the versions a kept one can be compared with. */
export interface OfferedReads {
  /** The version saved just before the kept one. */
  readonly before: RoadmapSnapshotMetadata | undefined
  /** The versions published last, of which the public sees one or none. */
  readonly lastPublished: readonly RoadmapSnapshotMetadata[]
  /** The newest versions: at least five, or all there are. */
  readonly newest: readonly RoadmapSnapshotMetadata[]
}

/**
 * The versions to offer first beside the one kept, each once under the first reason that
 * fits, and whether there are others. The kept version and those offered are four at most,
 * so any other shows among the five newest.
 */
export function comparisonOffers(
  keptId: string,
  { before, lastPublished, newest }: OfferedReads,
): { offers: readonly ComparisonOffer[]; hasMore: boolean } {
  const published = lastPublished.find(({ isPublished }) => isPublished)
  const listed = new Set([keptId])
  const offers: ComparisonOffer[] = []
  const offer = (
    reason: ComparisonOffer["reason"],
    version: RoadmapSnapshotMetadata | undefined,
  ) => {
    if (version === undefined || listed.has(version.id)) return
    listed.add(version.id)
    offers.push({ reason, version, isPublic: version.id === published?.id })
  }
  offer("before", before)
  offer("published", published)
  offer(
    "latestDraft",
    newest.find(({ isLatestDraft }) => isLatestDraft),
  )
  return { offers, hasMore: newest.some(({ id }) => !listed.has(id)) }
}
