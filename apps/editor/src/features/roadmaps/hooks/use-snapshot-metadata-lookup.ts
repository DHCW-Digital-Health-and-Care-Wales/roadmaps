import { useQuery, useQueryClient } from "@tanstack/react-query"
import { use } from "react"

import { heldApiSessionOf } from "@/domain/auth/auth-client"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapSnapshotMetadata } from "@/domain/roadmap/roadmap-snapshot"
import { useAuth } from "@/features/auth/use-auth"

import { RoadmapScopeContext } from "../roadmap-scope"
import { useSnapshotsRepository } from "../snapshots-repository-context"
import {
  cachedSnapshotMetadata,
  roadmapSnapshotQueryOptions,
  snapshotKeysFor,
} from "./snapshot-queries"

export type SnapshotMetadataLookup =
  | { readonly status: "idle" }
  | { readonly status: "loading" }
  | { readonly status: "loaded"; readonly metadata: RoadmapSnapshotMetadata }
  | { readonly status: "unavailable" }

const EMPTY_ROADMAP = { id: "", itemsLocation: "" } as const

/**
 * Resolves metadata for `snapshotId` when `enabled` is true (`STY-218` D3, D5):
 * checks the cached snapshot detail and both history filter pages synchronously first,
 * and fetches `GET …/snapshots/{snapshotId}` through TanStack Query only when off-page.
 * Failures fall back to `"unavailable"` without blocking confirmation, while `401`
 * responses expire the session through the central `QueryCache.onError` handler.
 */
export function useSnapshotMetadataLookup(
  roadmap: Pick<Roadmap, "id" | "itemsLocation"> | null,
  snapshotId: string | null,
  enabled: boolean,
): SnapshotMetadataLookup {
  const queryClient = useQueryClient()
  const tenantSlug = use(RoadmapScopeContext)
  const snapshotsRepository = useSnapshotsRepository(tenantSlug)
  const { state: authState } = useAuth()
  const personId = heldApiSessionOf(authState)?.personId ?? null
  const keys = snapshotKeysFor(personId, tenantSlug)

  const cached =
    enabled && roadmap !== null && snapshotId !== null
      ? cachedSnapshotMetadata(queryClient, keys, roadmap.id, snapshotId)
      : undefined

  const shouldFetch =
    enabled &&
    roadmap !== null &&
    snapshotId !== null &&
    snapshotsRepository !== null &&
    cached === undefined

  const query = useQuery({
    ...roadmapSnapshotQueryOptions(
      snapshotsRepository,
      keys,
      roadmap ?? EMPTY_ROADMAP,
      snapshotId ?? "",
    ),
    enabled: shouldFetch,
    retry: false,
  })

  if (!enabled || roadmap === null || snapshotId === null) {
    return { status: "idle" }
  }
  if (cached !== undefined) {
    return { status: "loaded", metadata: cached }
  }
  if (snapshotsRepository === null) {
    return { status: "unavailable" }
  }
  if (query.data?.status === "loaded") {
    return { status: "loaded", metadata: query.data.snapshot }
  }
  if (query.isPending || query.isFetching) {
    return { status: "loading" }
  }
  return { status: "unavailable" }
}
