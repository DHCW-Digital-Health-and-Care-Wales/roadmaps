import {
  zListEntryUsageResponse,
  zOrganisationUsageResponse,
} from "@roadmaps/api-types"
import type { ZodMiniType } from "zod/mini"

import type {
  CategoryChangeOutcome,
  CategoryEdit,
  NewCategoryOutcome,
} from "@/domain/roadmap/category-changes"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type {
  NewOrganisationOutcome,
  OrganisationChangeOutcome,
  OrganisationEdit,
  OrganisationInput,
} from "@/domain/roadmap/organisation-changes"
import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"
import type {
  ListEntryUsage,
  TenantListsAdminRepository,
} from "@/domain/roadmap/tenant-lists-admin-repository"

import type { ApiHttpClient } from "./api-http-client"
import { addCategory, changeCategory } from "./category-writes"
import { addOrganisation, changeOrganisation } from "./organisation-writes"
import {
  createTenantApiContext,
  type TenantApiContext,
} from "./tenant-api-context"

interface ApiTenantListsAdminRepositoryOptions {
  http: ApiHttpClient
  /** The tenant whose lists it reads, for good. */
  tenantSlug: string
}

/** What changing one tenant's shared lists needs from the API. */
export class ApiTenantListsAdminRepository implements TenantListsAdminRepository {
  readonly #context: TenantApiContext

  constructor({ http, tenantSlug }: ApiTenantListsAdminRepositoryOptions) {
    this.#context = createTenantApiContext(http, tenantSlug)
  }

  getFamilyUsage(
    familyId: string,
    options?: RepositoryReadOptions,
  ): Promise<ListEntryUsage> {
    return this.#getUsage(
      "families",
      familyId,
      zListEntryUsageResponse,
      options,
    )
  }

  getCategoryUsage(
    categoryId: string,
    options?: RepositoryReadOptions,
  ): Promise<ListEntryUsage> {
    return this.#getUsage(
      "categories",
      categoryId,
      zListEntryUsageResponse,
      options,
    )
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

  async getOrganisationUsage(
    organisationId: string,
    options?: RepositoryReadOptions,
  ): Promise<ListEntryUsage> {
    const { draftItemCount, publishedItemCount, ...roadmaps } =
      await this.#getUsage(
        "organisations",
        organisationId,
        zOrganisationUsageResponse,
        options,
      )
    return {
      ...roadmaps,
      itemCounts: { drafts: draftItemCount, published: publishedItemCount },
    }
  }

  changeOrganisation(
    edit: OrganisationEdit,
  ): Promise<OrganisationChangeOutcome> {
    return changeOrganisation(this.#context, edit)
  }

  #getUsage<Usage>(
    list: "families" | "categories" | "organisations",
    id: string,
    schema: ZodMiniType<Usage>,
    { signal }: RepositoryReadOptions = {},
  ): Promise<Usage> {
    const { http, tenantPath } = this.#context
    return http.get(
      `${tenantPath}/${list}/${encodeURIComponent(id)}/usage`,
      schema,
      { signal },
    )
  }
}
