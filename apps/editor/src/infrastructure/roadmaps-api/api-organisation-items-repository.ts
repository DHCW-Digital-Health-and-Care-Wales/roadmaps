import {
  zRoadmapItemsResponse,
  zTenantItemsResponse,
  type RoadmapItemsResponse,
} from "@roadmaps/api-types"

import type {
  ItemsAtRevision,
  OrganisationItemsRepository,
} from "@/domain/roadmap/organisation-items-repository"
import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"

import type { ApiHttpClient } from "./api-http-client"
import {
  createTenantApiContext,
  roadmapPath,
  type TenantApiContext,
} from "./tenant-api-context"
import { toRoadmapItem } from "./to-roadmap-item"

interface ApiOrganisationItemsRepositoryOptions {
  http: ApiHttpClient
  tenantSlug: string
}

function toItemsAtRevision({
  revision,
  items,
}: RoadmapItemsResponse): ItemsAtRevision {
  return { revision, items: items.map(toRoadmapItem) }
}

/** One tenant's current items, all at once (STY-318) or a roadmap at a time. */
export class ApiOrganisationItemsRepository implements OrganisationItemsRepository {
  readonly #context: TenantApiContext

  constructor({ http, tenantSlug }: ApiOrganisationItemsRepositoryOptions) {
    this.#context = createTenantApiContext(http, tenantSlug)
  }

  async listAllItems({ signal }: RepositoryReadOptions = {}): Promise<
    ReadonlyMap<string, ItemsAtRevision>
  > {
    const { roadmaps } = await this.#context.http.get(
      `${this.#context.tenantPath}/items`,
      zTenantItemsResponse,
      { signal },
    )
    return new Map(
      roadmaps.map((roadmap) => [roadmap.id, toItemsAtRevision(roadmap)]),
    )
  }

  async listItemsOf(
    itemsLocation: string,
    { signal }: RepositoryReadOptions = {},
  ): Promise<ItemsAtRevision> {
    return toItemsAtRevision(
      await this.#context.http.get(
        `${roadmapPath(this.#context, itemsLocation)}/items`,
        zRoadmapItemsResponse,
        { signal },
      ),
    )
  }
}
