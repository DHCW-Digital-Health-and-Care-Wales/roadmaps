import { useQuery } from "@tanstack/react-query"
import { use } from "react"

import { heldApiSessionOf } from "@/domain/auth/auth-client"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { useAuth } from "@/features/auth/use-auth"

import { RoadmapScopeContext } from "../roadmap-scope"
import { useSnapshotsRepository } from "../snapshots-repository-context"
import {
  roadmapSnapshotQueryOptions,
  snapshotKeysFor,
} from "./snapshot-queries"

/**
 * Reads one saved snapshot of `roadmap` in API mode, isolated by person, tenant,
 * roadmap and snapshot ID (STY-188 D14, STY-229 S2). Keeps the loaded snapshot visible
 * while the session is expired (`heldApiSessionOf` keeps `personId` stable across
 * `connected → expired → connected` for the same person, `3R3`), and never runs in
 * Google Sheets mode (`repository === null`).
 */
export function useRoadmapSnapshot(
  roadmap: Pick<Roadmap, "id" | "itemsLocation"> | null,
  snapshotId: string,
) {
  const tenantSlug = use(RoadmapScopeContext)
  const repository = useSnapshotsRepository(tenantSlug)
  const { state } = useAuth()
  const personId = heldApiSessionOf(state)?.personId ?? null
  const connected = state.status === "connected"
  const keys = snapshotKeysFor(personId, tenantSlug)
  return useQuery({
    ...roadmapSnapshotQueryOptions(repository, keys, roadmap, snapshotId),
    enabled:
      connected &&
      repository !== null &&
      roadmap !== null &&
      personId !== null &&
      snapshotId !== "",
  })
}
