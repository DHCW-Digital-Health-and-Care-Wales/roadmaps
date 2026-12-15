import { createQuery } from "@tanstack/svelte-query"

import { useRoadmapRepository } from "../roadmap-repository-context.svelte.ts"
import { useRoadmapKeys } from "../roadmap-scope.svelte.ts"
import { useEnabledWhileConnected } from "./enabled-while-connected.svelte.ts"
import { organisationListQueryOptions } from "./roadmap-queries"

/**
 * The organisation list (ADR-014), fetched while connected, like the roadmap's items,
 * which name organisations by id. The list is data the repository serves, never a
 * constant.
 */
export function useOrganisations() {
  const repository = useRoadmapRepository()
  const keys = useRoadmapKeys()
  const options = useEnabledWhileConnected(() =>
    organisationListQueryOptions(repository.current, keys.current),
  )
  return createQuery(options)
}
