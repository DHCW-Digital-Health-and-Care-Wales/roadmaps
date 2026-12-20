import type { ApiHttpClient } from "./api-http-client"

/** Per-tenant HTTP transport shared by tenant-scoped API repository modules. */
export interface TenantApiContext {
  readonly http: ApiHttpClient
  /** The tenant's own path (`/tenants/<encoded-slug>`), its slug one encoded segment. */
  readonly tenantPath: string
}

/** Builds a tenant-scoped API context with `tenantSlug` encoded as one path segment. */
export function createTenantApiContext(
  http: ApiHttpClient,
  tenantSlug: string,
): TenantApiContext {
  return {
    http,
    tenantPath: `/tenants/${encodeURIComponent(tenantSlug)}`,
  }
}

/** Encodes a roadmap's API UUID (`Roadmap.itemsLocation`) as one path segment under the tenant. */
export function roadmapPath(
  context: TenantApiContext,
  roadmapUuid: string,
): string {
  return `${context.tenantPath}/roadmaps/${encodeURIComponent(roadmapUuid)}`
}
