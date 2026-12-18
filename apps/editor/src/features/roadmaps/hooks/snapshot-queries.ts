import { queryOptions } from "@tanstack/react-query"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapSnapshotsRepository } from "@/domain/roadmap/roadmap-snapshots-repository"
import {
  authScopedQueryKey,
  tenantQueryKey,
} from "@/features/auth/auth-scoped-queries"

/**
 * Query keys for saved roadmap snapshots, isolated by authenticated person, tenant,
 * roadmap and snapshot ID (STY-188 D14, STY-229 D1). Extends `tenantQueryKey` (and
 * therefore `authScopedQueryKey`) so sign-out, person-mismatch and tenant-removal drop
 * every cached snapshot, while staying outside `roadmapKeysFor` / `roadmapKeyScope` so
 * snapshot reads never overwrite or invalidate draft content.
 *
 * `STY-188` adds `list(...)` under `roadmap(roadmapId)`.
 */
export function snapshotKeysFor(
  personId: string | null,
  tenantSlug: string | null,
) {
  const all =
    tenantSlug === null
      ? ([...authScopedQueryKey, "snapshots", personId ?? ""] as const)
      : ([...tenantQueryKey(tenantSlug), "snapshots", personId ?? ""] as const)
  return {
    all,
    roadmap: (roadmapId: string) => [...all, roadmapId] as const,
    detail: (roadmapId: string, snapshotId: string) =>
      [...all, roadmapId, "detail", snapshotId] as const,
  }
}

export type SnapshotKeys = ReturnType<typeof snapshotKeysFor>

/**
 * Single saved snapshot detail query (`GET …/snapshots/{snapshotId}`, STY-229 S2).
 * Never polls in the background (`STY-191`).
 */
export function roadmapSnapshotQueryOptions(
  repository: RoadmapSnapshotsRepository | null,
  keys: SnapshotKeys,
  roadmap: Pick<Roadmap, "id" | "itemsLocation"> | null,
  snapshotId: string,
) {
  return queryOptions({
    queryKey: keys.detail(roadmap?.id ?? "", snapshotId),
    queryFn: ({ signal }) => {
      if (!repository || !roadmap) {
        throw new Error(
          "roadmapSnapshotQueryOptions ran without a snapshots repository or loaded roadmap",
        )
      }
      return repository.getSnapshot(roadmap, snapshotId, {
        signal,
      })
    },
    refetchInterval: false as const,
  })
}
