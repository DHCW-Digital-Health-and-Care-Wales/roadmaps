import { createContext, use, type ReactNode } from "react"

import type {
  TenantListsAdminRepository,
  TenantListsAdminRepositoryFor,
} from "@/domain/roadmap/tenant-lists-admin-repository"

const ListsAdminRepositoryContext =
  createContext<TenantListsAdminRepositoryFor | null>(null)

export interface ListsAdminRepositoryProviderProps {
  /** Created by the composition root; tests pass a fake's. */
  repositoryFor: TenantListsAdminRepositoryFor
  children: ReactNode
}

export function ListsAdminRepositoryProvider({
  repositoryFor,
  children,
}: ListsAdminRepositoryProviderProps) {
  return (
    <ListsAdminRepositoryContext value={repositoryFor}>
      {children}
    </ListsAdminRepositoryContext>
  )
}

function useListsAdminRepositoryFor(): TenantListsAdminRepositoryFor {
  const repositoryFor = use(ListsAdminRepositoryContext)
  if (!repositoryFor) {
    throw new Error(
      "useListsAdminRepository must be used within a ListsAdminRepositoryProvider",
    )
  }
  return repositoryFor
}

/**
 * The lists admin repository of `tenantSlug`, or `null` in Google Sheets mode and
 * outside any tenant (ADR-002, STY-274).
 */
// eslint-disable-next-line react-refresh/only-export-components -- context and its hook belong together
export function useListsAdminRepository(
  tenantSlug: string | null,
): TenantListsAdminRepository | null {
  return useListsAdminRepositoryFor()(tenantSlug)
}
