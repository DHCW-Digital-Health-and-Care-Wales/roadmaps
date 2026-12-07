import type { RoadmapChanges } from "../roadmap-changes"
import type { RoadmapRepository } from "../roadmap-repository"
import { settled } from "./contract-outcome"

/**
 * Publishes `changes` with `repository`, then reads Product A's items: the outcome, or
 * what the publish rejected with, beside the items a read then gives.
 */
export async function publishAndRead(
  repository: RoadmapRepository,
  changes: RoadmapChanges,
) {
  const outcome = await repository
    .publishRoadmapChanges("producta", changes)
    .then(settled, (error: unknown) => error)
  return { outcome, read: await repository.listRoadmapItems("producta") }
}
