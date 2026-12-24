import { zListEntryUsageResponse } from "@roadmaps/api-types"

import type {
  CategoryChangeOutcome,
  CategoryEdit,
  NewCategoryOutcome,
} from "@/domain/roadmap/category-changes"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type {
  NewOrganisationOutcome,
  OrganisationInput,
} from "@/domain/roadmap/organisation-changes"
import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"
import type {
  ListEntryUsage,
  TenantListsAdminRepository,
} from "@/domain/roadmap/tenant-lists-admin-repository"

import type { ApiHttpClient } from "./api-http-client"
import { addCategory, changeCategory } from "./category-writes"
import { addOrganisation } from "./organisation-writes"
import {
  createTenantApiContext,
  type TenantApiContext,
} from "./tenant-api-context"

interface ApiTenantListsAdminRepositoryOptions {
  http: ApiHttpClient
  /** The tenant whose lists it reads, for good. */
  tenantSlug: string
}

/** What changing one tenant's shared lists needs from the API (STY-273, STY-274). */
export class ApiTenantListsAdminRepository implements TenantListsAdminRepository {
  readonly #context: TenantApiContext

  constructor({ http, tenantSlug }: ApiTenantListsAdminRepositoryOptions) {
    this.#context = createTenantApiContext(http, tenantSlug)
  }

  getFamilyUsage(
    familyId: string,
    options?: RepositoryReadOptions,
  ): Promise<ListEntryUsage> {
    return this.#getUsage("families", familyId, options)
  }

  getCategoryUsage(
    categoryId: string,
    options?: RepositoryReadOptions,
  ): Promise<ListEntryUsage> {
    return this.#getUsage("categories", categoryId, options)
  }

  addCategory(name: LocalisedText): Promise<NewCategoryOutcome> {
    return addCategory(this.#context, name)
  }

  changeCategory(edit: CategoryEdit): Promise<CategoryChangeOutcome> {
    return changeCategory(this.#context, edit)
  }

  addOrganisation(input: OrganisationInput): Promise<NewOrganisationOutcome> {
    return addOrganisation(this.#context, input)
  }

  #getUsage(
    list: "families" | "categories",
    id: string,
    { signal }: RepositoryReadOptions = {},
  ): Promise<ListEntryUsage> {
    const { http, tenantPath } = this.#context
    return http.get(
      `${tenantPath}/${list}/${encodeURIComponent(id)}/usage`,
      zListEntryUsageResponse,
      { signal },
    )
  }
}
