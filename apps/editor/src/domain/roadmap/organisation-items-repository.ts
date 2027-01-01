import type { RoadmapItem } from "./roadmap-item"
import type { RepositoryReadOptions } from "./roadmap-repository"

/** A roadmap's items in its shared draft, and the roadmap's revision as they were read. */
export interface ItemsAtRevision {
  readonly revision: number
  readonly items: readonly RoadmapItem[]
}

/**
 * Every roadmap's items at once, for a search (STY-320). API mode only: Sheets mode has no
 * search. Apart from `RoadmapRepository`, whose item reads set what a save is based on, as
 * a search reads items again that a roadmap's page may still hold as they were.
 */
export interface OrganisationItemsRepository {
  /**
   * The items of every roadmap that isn't retired, by `Roadmap.itemsLocation`, a roadmap
   * with none included.
   */
  listAllItems(
    options?: RepositoryReadOptions,
  ): Promise<ReadonlyMap<string, ItemsAtRevision>>
  /** One roadmap's, by its `Roadmap.itemsLocation`. */
  listItemsOf(
    itemsLocation: string,
    options?: RepositoryReadOptions,
  ): Promise<ItemsAtRevision>
}

/** The repository for a tenant; `null` in Sheets mode or outside any tenant. */
export type OrganisationItemsRepositoryFor = (
  tenantSlug: string | null,
) => OrganisationItemsRepository | null
