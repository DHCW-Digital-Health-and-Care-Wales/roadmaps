import type {
  CategoryChangeOutcome,
  CategoryEdit,
  NewCategoryOutcome,
} from "./category-changes"
import type { LocalisedText } from "./localised-text"
import type {
  NewOrganisationOutcome,
  OrganisationInput,
} from "./organisation-changes"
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
 * API mode only, for a member who may edit the lists. Its writes send only what the
 * domain's checks pass, and settle a lost answer themselves, so never retry one.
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
  /** The roadmaps that use the category now; rejects as `getFamilyUsage` does. */
  getCategoryUsage(
    categoryId: string,
    options?: RepositoryReadOptions,
  ): Promise<ListEntryUsage>
  /** Adds a category, its name as `checkCategoryName` gives it. */
  addCategory(name: LocalisedText): Promise<NewCategoryOutcome>
  /** Renames a category, on every roadmap that uses it. */
  changeCategory(edit: CategoryEdit): Promise<CategoryChangeOutcome>
  /** Adds an organisation, as `checkOrganisationInput` gives it. */
  addOrganisation(input: OrganisationInput): Promise<NewOrganisationOutcome>
}

/** The lists admin repository for a tenant; `null` in Sheets mode or outside any tenant. */
export type TenantListsAdminRepositoryFor = (
  tenantSlug: string | null,
) => TenantListsAdminRepository | null
