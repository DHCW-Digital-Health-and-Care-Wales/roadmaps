import { createContext, use, type ReactNode } from "react"

import type {
  OrganisationItemsRepository,
  OrganisationItemsRepositoryFor,
} from "@/domain/roadmap/organisation-items-repository"

const OrganisationItemsRepositoryContext =
  createContext<OrganisationItemsRepositoryFor | null>(null)

export interface OrganisationItemsRepositoryProviderProps {
  /** Created by the composition root; tests pass a fake's. */
  repositoryFor: OrganisationItemsRepositoryFor
  children: ReactNode
}

export function OrganisationItemsRepositoryProvider({
  repositoryFor,
  children,
}: OrganisationItemsRepositoryProviderProps) {
  return (
    <OrganisationItemsRepositoryContext value={repositoryFor}>
      {children}
    </OrganisationItemsRepositoryContext>
  )
}

function useOrganisationItemsRepositoryFor(): OrganisationItemsRepositoryFor {
  const repositoryFor = use(OrganisationItemsRepositoryContext)
  if (!repositoryFor) {
    throw new Error(
      "useOrganisationItemsRepository must be used within an OrganisationItemsRepositoryProvider",
    )
  }
  return repositoryFor
}

/** The repository of `tenantSlug`'s items; `null` in Sheets mode, which has no search. */
// eslint-disable-next-line react-refresh/only-export-components -- context and its hook belong together
export function useOrganisationItemsRepository(
  tenantSlug: string,
): OrganisationItemsRepository | null {
  return useOrganisationItemsRepositoryFor()(tenantSlug)
}
