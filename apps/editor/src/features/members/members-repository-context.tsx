import { createContext, use, type ReactNode } from "react"

import type { MembersRepository } from "@/domain/members/members-repository"

import { useForgetLostManagement } from "./members-queries"

/**
 * A tenant's members repository (STY-113 D10): in API mode the tenant's own, the same
 * each time it is asked for, and `null` outside any tenant and in Sheets mode, which has
 * no members.
 */
export type MembersRepositoryFor = (
  tenantSlug: string | null,
) => MembersRepository | null

const MembersRepositoryContext = createContext<MembersRepositoryFor | null>(
  null,
)

export interface MembersRepositoryProviderProps {
  /** Created by the composition root; tests pass a fake's. */
  repositoryFor: MembersRepositoryFor
  children: ReactNode
}

/** Also, on whichever page the person is, forgets a tenant's Admin-only lists once a
 * session check shows its `members:manage` gone, and all its members data once the
 * tenant leaves the session where they managed members (STY-113 D15).
 */
export function MembersRepositoryProvider({
  repositoryFor,
  children,
}: MembersRepositoryProviderProps) {
  useForgetLostManagement()
  return (
    <MembersRepositoryContext value={repositoryFor}>
      {children}
    </MembersRepositoryContext>
  )
}

function useMembersRepositoryFor(): MembersRepositoryFor {
  const repositoryFor = use(MembersRepositoryContext)
  if (!repositoryFor) {
    throw new Error(
      "useMembersRepository must be used within a MembersRepositoryProvider",
    )
  }
  return repositoryFor
}

/** The members repository of `tenantSlug`, or `null` where there is none. */
// eslint-disable-next-line react-refresh/only-export-components -- context and its hook belong together
export function useMembersRepository(
  tenantSlug: string | null,
): MembersRepository | null {
  return useMembersRepositoryFor()(tenantSlug)
}
