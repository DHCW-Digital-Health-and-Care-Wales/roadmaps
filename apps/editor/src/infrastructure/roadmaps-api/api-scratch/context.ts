import type { Roadmap } from "@/domain/roadmap/roadmap"

import type { ApiHttpClient } from "../api-http-client"

/** Per-tenant HTTP transport shared by `ApiRoadmapScratchRepository`'s internal modules. */
export interface ScratchApiContext {
  readonly http: ApiHttpClient
  /** The tenant's own path (`/tenants/<encoded-slug>`), its slug one encoded segment. */
  readonly tenantPath: string
}

/** Encodes a roadmap's API UUID (`Roadmap.itemsLocation`) as one path segment under the tenant. */
export function roadmapPath(
  context: ScratchApiContext,
  roadmap: Pick<Roadmap, "itemsLocation">,
): string {
  return `${context.tenantPath}/roadmaps/${encodeURIComponent(roadmap.itemsLocation)}`
}

/** Path to the caller's private scratch resource for `roadmap`. */
export function scratchPath(
  context: ScratchApiContext,
  roadmap: Pick<Roadmap, "itemsLocation">,
): string {
  return `${roadmapPath(context, roadmap)}/scratch`
}
