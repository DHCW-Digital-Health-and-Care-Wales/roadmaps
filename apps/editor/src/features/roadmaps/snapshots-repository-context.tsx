import { createContext, use, type ReactNode } from "react"

import type {
  RoadmapSnapshotsRepository,
  RoadmapSnapshotsRepositoryFor,
} from "@/domain/roadmap/roadmap-snapshots-repository"

const SnapshotsRepositoryContext =
  createContext<RoadmapSnapshotsRepositoryFor | null>(null)

export interface SnapshotsRepositoryProviderProps {
  /** Created by the composition root; tests pass a fake's. */
  repositoryFor: RoadmapSnapshotsRepositoryFor
  children: ReactNode
}

export function SnapshotsRepositoryProvider({
  repositoryFor,
  children,
}: SnapshotsRepositoryProviderProps) {
  return (
    <SnapshotsRepositoryContext value={repositoryFor}>
      {children}
    </SnapshotsRepositoryContext>
  )
}

function useSnapshotsRepositoryFor(): RoadmapSnapshotsRepositoryFor {
  const repositoryFor = use(SnapshotsRepositoryContext)
  if (!repositoryFor) {
    throw new Error(
      "useSnapshotsRepository must be used within a SnapshotsRepositoryProvider",
    )
  }
  return repositoryFor
}

/**
 * The snapshots repository of `tenantSlug`, or `null` in Google Sheets mode and
 * outside any tenant (ADR-002, STY-188 D17, STY-229 D2).
 */
// eslint-disable-next-line react-refresh/only-export-components -- context and its hook belong together
export function useSnapshotsRepository(
  tenantSlug: string | null,
): RoadmapSnapshotsRepository | null {
  return useSnapshotsRepositoryFor()(tenantSlug)
}
