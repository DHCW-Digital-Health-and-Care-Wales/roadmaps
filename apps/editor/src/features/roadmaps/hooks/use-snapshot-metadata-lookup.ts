import { useQueryClient } from "@tanstack/react-query"
import { use, useEffect, useLayoutEffect, useRef, useState } from "react"

import { heldApiSessionOf } from "@/domain/auth/auth-client"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapSnapshotMetadata } from "@/domain/roadmap/roadmap-snapshot"
import { useAuth } from "@/features/auth/use-auth"
import { toAppError } from "@/lib/errors"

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

/**
 * Resolves metadata for `snapshotId` when `enabled` is true (`STY-218` D3, D5):
 * checks the cached snapshot detail and both history filter pages synchronously first,
 * and fetches `GET …/snapshots/{snapshotId}` through TanStack Query only when off-page.
 * Failures other than `401` fall back to `"unavailable"` without blocking confirmation;
 * `401` signals `onUnauthenticated` so `3R3` handles expired sessions without bypass.
 */
export function useSnapshotMetadataLookup(
  roadmap: Pick<Roadmap, "id" | "itemsLocation"> | null,
  snapshotId: string | null,
  enabled: boolean,
  options: { readonly onUnauthenticated?: (() => void) | undefined } = {},
): SnapshotMetadataLookup {
  const queryClient = useQueryClient()
  const tenantSlug = use(RoadmapScopeContext)
  const snapshotsRepository = useSnapshotsRepository(tenantSlug)
  const { state: authState } = useAuth()
  const personId = heldApiSessionOf(authState)?.personId ?? null
  const roadmapId = roadmap?.id ?? null
  const itemsLocation = roadmap?.itemsLocation ?? null
  const keys = snapshotKeysFor(personId, tenantSlug)
  const cached =
    enabled && roadmapId !== null && snapshotId !== null
      ? cachedSnapshotMetadata(queryClient, keys, roadmapId, snapshotId)
      : undefined

  const [fetched, setFetched] = useState<{
    readonly key: string
    readonly result: Exclude<SnapshotMetadataLookup, { status: "idle" }>
  } | null>(null)

  const lookupKey =
    enabled &&
    roadmapId !== null &&
    itemsLocation !== null &&
    snapshotId !== null
      ? `${personId ?? ""}/${tenantSlug ?? ""}/${roadmapId}/${snapshotId}`
      : null

  const onUnauthenticatedRef = useRef(options.onUnauthenticated)
  useLayoutEffect(() => {
    onUnauthenticatedRef.current = options.onUnauthenticated
  })

  useEffect(() => {
    if (
      lookupKey === null ||
      cached !== undefined ||
      roadmapId === null ||
      itemsLocation === null ||
      snapshotId === null ||
      snapshotsRepository === null
    ) {
      return
    }
    let cancelled = false
    const query = roadmapSnapshotQueryOptions(
      snapshotsRepository,
      snapshotKeysFor(personId, tenantSlug),
      { id: roadmapId, itemsLocation },
      snapshotId,
    )
    void queryClient
      .query(query)
      .then((outcome) => {
        if (cancelled) return
        if (outcome.status === "loaded") {
          setFetched({
            key: lookupKey,
            result: { status: "loaded", metadata: outcome.snapshot },
          })
          return
        }
        setFetched({ key: lookupKey, result: { status: "unavailable" } })
      })
      .catch((caught: unknown) => {
        if (cancelled) return
        if (toAppError(caught).kind === "unauthenticated") {
          onUnauthenticatedRef.current?.()
        }
        setFetched({ key: lookupKey, result: { status: "unavailable" } })
      })
    return () => {
      cancelled = true
    }
  }, [
    cached,
    itemsLocation,
    lookupKey,
    personId,
    queryClient,
    roadmapId,
    snapshotId,
    snapshotsRepository,
    tenantSlug,
  ])

  if (lookupKey === null) return { status: "idle" }
  if (cached !== undefined) return { status: "loaded", metadata: cached }
  if (snapshotsRepository === null) return { status: "unavailable" }
  if (fetched !== null && fetched.key === lookupKey) return fetched.result
  return { status: "loading" }
}
