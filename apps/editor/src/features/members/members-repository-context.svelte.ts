import { getContext, setContext } from "svelte"

import type { MembersRepository } from "@/domain/members/members-repository"

import { useForgetLostManagement } from "./members-queries.svelte.ts"

/**
 * A tenant's members repository (STY-113 D10): in API mode the tenant's own, the same
 * each time it is asked for, and `null` outside any tenant and in Sheets mode, which has
 * no members.
 */
export type MembersRepositoryFor = (
  tenantSlug: string | null,
) => MembersRepository | null

const MEMBERS_REPOSITORY_KEY = Symbol("MembersRepositoryContext")

/**
 * Provides the members repository factory and forgets a tenant's Admin-only lists once a
 * session check shows its `members:manage` gone, and all its members data once the tenant
 * leaves the session where they managed members (STY-113 D15).
 */
export function provideMembersRepository(
  repositoryFor: MembersRepositoryFor,
): MembersRepositoryFor {
  setContext(MEMBERS_REPOSITORY_KEY, repositoryFor)
  useForgetLostManagement()
  return repositoryFor
}

/** Reads the members repository factory; throws outside `provideMembersRepository()`. */
function useMembersRepositoryFor(): MembersRepositoryFor {
  const repositoryFor = getContext<MembersRepositoryFor | undefined>(
    MEMBERS_REPOSITORY_KEY,
  )
  if (!repositoryFor) {
    throw new Error(
      "useMembersRepository must be used after provideMembersRepository()",
    )
  }
  return repositoryFor
}

/** The members repository of `tenantSlug`, or `null` where there is none, reactive to slug changes. */
export function useMembersRepository(
  tenantSlug: string | null | (() => string | null),
): { readonly current: MembersRepository | null } {
  const repositoryFor = useMembersRepositoryFor()
  const getSlug =
    typeof tenantSlug === "function" ? tenantSlug : () => tenantSlug
  const slug = $derived(getSlug())
  const repository = $derived(repositoryFor(slug))
  return {
    get current() {
      return repository
    },
  }
}
