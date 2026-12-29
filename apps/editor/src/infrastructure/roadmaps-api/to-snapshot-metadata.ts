import type { RoadmapSnapshotResponse } from "@roadmaps/api-types"

import type { RoadmapSnapshotMetadata } from "@/domain/roadmap/roadmap-snapshot"
import { AppError } from "@/lib/errors"

/** A saved version as the API lists it, alone or beside what it changed, as the domain's. */
export function toSnapshotMetadata(
  response: RoadmapSnapshotResponse,
): RoadmapSnapshotMetadata {
  if (!Number.isSafeInteger(response.revision) || response.revision < 1) {
    throw new AppError("invalid-response", {
      message: "Roadmaps API returned a snapshot with a non-positive revision",
    })
  }
  return {
    id: response.id,
    revision: response.revision,
    kind: response.kind,
    createdAt: response.createdAt,
    author: {
      kind: response.author.kind,
      displayName: response.author.displayName,
    },
    note: response.note,
    isPublished: response.isPublished,
    isLatestDraft: response.isLatestDraft,
    lastPublishedAt: response.lastPublishedAt,
  }
}
