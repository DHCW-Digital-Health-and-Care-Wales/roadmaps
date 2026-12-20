import type { ApiHttpClient } from "../api-http-client"

/** Per-tenant HTTP transport shared by `ApiRoadmapRepository`'s internal resource modules. */
export interface TenantApiContext {
  readonly http: ApiHttpClient
  /** The tenant's own path (`/tenants/<encoded-slug>`), its slug one encoded segment. */
  readonly tenantPath: string
}
