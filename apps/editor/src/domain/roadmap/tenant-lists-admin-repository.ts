import type { RepositoryReadOptions } from "./roadmap-repository"

/**
 * The roadmaps that use an entry of a tenant's shared lists, by the id the data source
 * keeps each under (`Roadmap.itemsLocation`, never `Roadmap.id`). A roadmap may be in
 * both, or in either alone: its published version and its shared draft each name their own.
 */
export interface ListEntryUsage {
  readonly draftRoadmapIds: readonly string[]
  readonly publishedRoadmapIds: readonly string[]
}

/**
 * What changing a tenant's shared lists needs beyond `RoadmapRepository` (ADR-002, STY-274):
 * API mode only, for a member who may edit the lists.
 */
export interface TenantListsAdminRepository {
  /**
   * The roadmaps that use the family now. Rejects with `AppError`: `forbidden` once the
   * member's role may not edit the lists, `not-found` once the family is not listed.
   */
  getFamilyUsage(
    familyId: string,
    options?: RepositoryReadOptions,
  ): Promise<ListEntryUsage>
}

/** The lists admin repository for a tenant; `null` in Sheets mode or outside any tenant. */
export type TenantListsAdminRepositoryFor = (
  tenantSlug: string | null,
) => TenantListsAdminRepository | null
