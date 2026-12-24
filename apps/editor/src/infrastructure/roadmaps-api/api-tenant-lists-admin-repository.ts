import { zListEntryUsageResponse } from "@roadmaps/api-types"

import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"
import type {
  ListEntryUsage,
  TenantListsAdminRepository,
} from "@/domain/roadmap/tenant-lists-admin-repository"

import type { ApiHttpClient } from "./api-http-client"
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
    { signal }: RepositoryReadOptions = {},
  ): Promise<ListEntryUsage> {
    const { http, tenantPath } = this.#context
    return http.get(
      `${tenantPath}/families/${encodeURIComponent(familyId)}/usage`,
      zListEntryUsageResponse,
      { signal },
    )
  }
}
