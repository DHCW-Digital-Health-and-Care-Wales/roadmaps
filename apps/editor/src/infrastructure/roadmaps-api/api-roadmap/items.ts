import { zRoadmapItemsResponse } from "@roadmaps/api-types"

import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"

import type { RoadmapItemsRevisionStore } from "../roadmap-items-revisions"
import { toRoadmapItem } from "../to-roadmap-item"
import { createUuid7 } from "../uuid7"
import type { TenantApiContext } from "./context"

interface RoadmapItemsResourceOptions {
  readonly context: TenantApiContext
  readonly resolveRoadmapUuid: (
    roadmapId: string,
    options: RepositoryReadOptions,
  ) => Promise<string>
  readonly itemsRevisions: RoadmapItemsRevisionStore
}

export interface RoadmapItemsResource {
  listRoadmapItems(
    roadmapId: string,
    options?: RepositoryReadOptions,
  ): Promise<RoadmapItem[]>
  newItemId(): string
}

/**
 * Tenant-scoped roadmap item reads and UUIDv7 item-ID minting behind
 * `ApiRoadmapRepository` (STY-138 S2, STY-155 S1, STY-225 S2).
 */
export function createRoadmapItemsResource({
  context: { http, tenantPath },
  resolveRoadmapUuid,
  itemsRevisions,
}: RoadmapItemsResourceOptions): RoadmapItemsResource {
  async function listRoadmapItems(
    roadmapId: string,
    { signal }: RepositoryReadOptions = {},
  ): Promise<RoadmapItem[]> {
    const uuid = await resolveRoadmapUuid(roadmapId, { signal })
    const { items, revision } = await http.get(
      `${tenantPath}/roadmaps/${encodeURIComponent(uuid)}/items`,
      zRoadmapItemsResponse,
      { signal },
    )
    const mapped = items.map(toRoadmapItem)
    itemsRevisions.set(uuid, revision)
    return mapped
  }

  function newItemId(): string {
    return createUuid7()
  }

  return {
    listRoadmapItems,
    newItemId,
  }
}
