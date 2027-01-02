import { heldApiSessionOf } from "@/domain/auth/auth-client"
import { useAuth } from "@/features/auth/use-auth"
import { useWorkspaceTenant } from "@/features/roadmaps/navigation/workspace-links"

import type { SearchOwner } from "./recent-searches"

/** Who searches, and the organisation whose workspace the page is in; `null` where there is none to search. */
export function useSearchOwner(): SearchOwner | null {
  const tenantSlug = useWorkspaceTenant()?.tenantSlug
  const personId = heldApiSessionOf(useAuth().state)?.personId
  return tenantSlug === undefined || personId === undefined
    ? null
    : { tenantSlug, personId }
}
