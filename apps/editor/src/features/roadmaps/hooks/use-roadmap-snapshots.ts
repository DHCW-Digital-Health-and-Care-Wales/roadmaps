import { useInfiniteQuery } from "@tanstack/react-query"
import { use } from "react"

import { heldApiSessionOf } from "@/domain/auth/auth-client"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { SnapshotHistoryFilter } from "@/domain/roadmap/roadmap-snapshot"
import { useAuth } from "@/features/auth/use-auth"

import { RoadmapScopeContext } from "../roadmap-scope"
import { useSnapshotsRepository } from "../snapshots-repository-context"
import {
  roadmapSnapshotsInfiniteQueryOptions,
  snapshotKeysFor,
} from "./snapshot-queries"

/**
 * Reads paginated snapshot history for `roadmap` under one filter (`"all"` or
 * `"published"`), isolated by person, tenant, roadmap and filter (`STY-188` S1, S7,
 * D12, D14). Keeps loaded pages visible while the session is expired (`heldApiSessionOf`
 * keeps `personId` stable across `connected → expired → connected` for the same person,
 * `3R3`), never mixes cursors across filters, never polls in the background, and stays
 * disabled in Google Sheets mode (`repository === null`).
 */
export function useRoadmapSnapshots(
  roadmap: Pick<Roadmap, "id" | "itemsLocation"> | null,
  filter: SnapshotHistoryFilter,
  enabled: boolean,
) {
  const tenantSlug = use(RoadmapScopeContext)
  const repository = useSnapshotsRepository(tenantSlug)
  const { state } = useAuth()
  const personId = heldApiSessionOf(state)?.personId ?? null
  const connected = state.status === "connected"
  const keys = snapshotKeysFor(personId, tenantSlug)
  return useInfiniteQuery({
    ...roadmapSnapshotsInfiniteQueryOptions(repository, keys, roadmap, filter),
    enabled:
      enabled &&
      connected &&
      repository !== null &&
      roadmap !== null &&
      personId !== null,
  })
}
