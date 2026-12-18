/**
 * Read-only view of a tenant's last-read roadmap items revisions, keyed by each
 * roadmap's UUID (`Roadmap.itemsLocation`; STY-138 S2, STY-225 S2).
 */
export interface RoadmapItemsRevisionReader {
  get(roadmapLocation: string): number | undefined
}

/**
 * Per-tenant store recording the `revision` returned by `GET …/roadmaps/{id}/items` so
 * `ApiRoadmapRepository` (writer) and `ApiRoadmapScratchRepository` (reader) share it
 * inside `composeApi()` without widening the shared `RoadmapRepository` port.
 */
export interface RoadmapItemsRevisionStore extends RoadmapItemsRevisionReader {
  set(roadmapLocation: string, revision: number): void
  /** Drops every cached revision (e.g. on sign-out or person mismatch, ADR-018). */
  clear(): void
}

export function createRoadmapItemsRevisionStore(): RoadmapItemsRevisionStore {
  const revisions = new Map<string, number>()
  return {
    get: (roadmapLocation) => revisions.get(roadmapLocation),
    set: (roadmapLocation, revision) => {
      revisions.set(roadmapLocation, revision)
    },
    clear: () => {
      revisions.clear()
    },
  }
}
