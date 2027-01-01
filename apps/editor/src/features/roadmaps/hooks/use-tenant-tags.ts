import { useQuery } from "@tanstack/react-query"

import {
  indexTenantTags,
  NO_TENANT_TAGS,
  type TenantTagsRead,
} from "../editing/item-tags"
import { useRoadmapRepository } from "../roadmap-repository-context"
import { useRoadmapKeys } from "../roadmap-scope"
import { useEnabledWhileConnected } from "./enabled-while-connected"
import { tagListQueryOptions } from "./roadmap-queries"

/**
 * The tenant's tags to suggest (STY-253), fetched while connected and only while
 * `needed`. A page never waits for them, nor says that they couldn't be read: it offers
 * what the roadmap has instead. Indexed once each time they are read, as there may be
 * 10,000 (ADR-015).
 */
export function useTenantTags(needed: boolean): TenantTagsRead {
  const options = useEnabledWhileConnected(
    tagListQueryOptions(useRoadmapRepository(), useRoadmapKeys()),
  )
  // Never the whole result, which is a new object on every render.
  const { data: tenant = NO_TENANT_TAGS, isFetching } = useQuery({
    ...options,
    enabled: options.enabled && needed,
    select: indexTenantTags,
  })
  return { tenant, settled: !isFetching }
}
