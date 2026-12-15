import {
  createMutation,
  useQueryClient,
  type QueryClient,
  type QueryKey,
} from "@tanstack/svelte-query"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import type {
  Conflict,
  PublishOutcome,
  RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type { RoadmapRepository } from "@/domain/roadmap/roadmap-repository"

import { repositoryInScope } from "../repository-in-scope"
import { useRoadmapRepository } from "../roadmap-repository-context.svelte.ts"
import { useRoadmapScope } from "../roadmap-scope.svelte.ts"
import type { RoadmapLists } from "./roadmap-lists-types"
import type { RoadmapKeys } from "./roadmap-queries"
import {
  type RoadmapWriteCall,
  type RoadmapWriteScope,
  useRoadmapWriteSettlement,
} from "./use-roadmap-write-scope.svelte.ts"

/**
 * The roadmap and its items as read, showing the text a refusal found (STY-026), in each
 * field no read during the publish changed from `since`, as read when it began; a field
 * one did change keeps that read's text, as it may be newer (DEF-003). With nothing
 * cached when it began, `since` is `undefined` and the read is shown as it is. A family
 * or category is named from `lists`, as cached.
 */
export interface CurrentText {
  roadmap: (
    roadmap: Roadmap,
    conflicts: readonly Conflict[],
    since: Roadmap | undefined,
    lists: RoadmapLists,
  ) => Roadmap
  items: (
    items: readonly RoadmapItem[],
    conflicts: readonly Conflict[],
    since: readonly RoadmapItem[] | undefined,
  ) => RoadmapItem[]
}

/** The roadmap list and the roadmap's items as cached when a publish began. */
export interface ReadBefore {
  roadmaps: readonly Roadmap[] | undefined
  items: readonly RoadmapItem[] | undefined
}

/** One publish of a roadmap's changes, as the mutation runs it. */
interface PublishCall extends RoadmapWriteCall {
  roadmapId: string
  repository: RoadmapRepository | null
  changes: RoadmapChanges
}

/** What a publish came to, and whether the reads once it settled did. */
export interface PublishResult {
  outcome: PublishOutcome
  readBack: boolean
}

/**
 * Publishes one roadmap's changes (ADR-012). A publish is never retried; whatever its
 * result, the roadmap and its items are read again before it settles, so the page shows
 * what the data source now holds, and `publish` resolves with whether that call's reads
 * all succeeded. A refusal first shows the text it found by `currentText`, so the page
 * shows it even if that read fails. What its answer patches and reads is the `scope` it
 * was made in, and its mutation key names the tab's scope, so a publish in one tenant
 * never locks a roadmap with the same id in another (STY-149 S3, as STY-142 S2); once
 * that scope is let go of, it patches and reads nothing, and is not read back.
 */
export function usePublishRoadmapChanges(
  roadmapId: string | (() => string),
  { currentText }: { currentText?: CurrentText } = {},
) {
  const repository = useRoadmapRepository()
  const queryClient = useQueryClient()
  const scope = useRoadmapScope()
  const getId = typeof roadmapId === "function" ? roadmapId : () => roadmapId
  const onSettled = useRoadmapWriteSettlement(getId)

  const mutation = createMutation<
    PublishOutcome,
    Error,
    PublishCall,
    ReadBefore
  >(() => ({
    mutationKey: ["publish-roadmap-changes", scope.current, getId()] as const,
    mutationFn: ({ changes, roadmapId: id, repository: repo }: PublishCall) =>
      repositoryInScope(repo).publishRoadmapChanges(id, changes),
    retry: false,
    onMutate: ({ scope: writeScope, roadmapId: id }) =>
      readBefore(queryClient, writeScope.keys, id),
    // Nothing of a session or tenant let go of since it began, as its cache may be the
    // next person's (STY-149 S3).
    onSuccess: (outcome, { scope: { keys, letGo }, roadmapId: id }, before) => {
      if (letGo()) return
      if (outcome.status === "refused" && currentText) {
        showCurrentText(queryClient, {
          keys,
          roadmapId: id,
          conflicts: outcome.conflicts,
          currentText,
          before,
        })
      }
    },
    onSettled,
  }))

  return {
    /** Resolves once the publish has settled and its reads with it. */
    publish: async (
      changes: RoadmapChanges,
      writeScope: RoadmapWriteScope,
    ): Promise<PublishResult> => {
      const call: PublishCall = {
        roadmapId: getId(),
        repository: repository.current,
        changes,
        scope: writeScope,
        readBack: false,
      }
      const outcome = await mutation.mutateAsync(call)
      return { outcome, readBack: call.readBack }
    },
  }
}

/** The roadmap list and the roadmap's items as cached now, before a publish. */
export function readBefore(
  queryClient: QueryClient,
  keys: RoadmapKeys,
  roadmapId: string,
): ReadBefore {
  return {
    roadmaps: queryClient.getQueryData(keys.list()),
    items: queryClient.getQueryData(keys.items(roadmapId)),
  }
}

/**
 * Writes the text a refusal found into the roadmap and its items as last read. The data
 * keeps its age, so it is read again as soon as it would have been.
 */
export function showCurrentText(
  queryClient: QueryClient,
  {
    keys,
    roadmapId,
    conflicts,
    currentText,
    before,
  }: {
    keys: RoadmapKeys
    roadmapId: string
    conflicts: readonly Conflict[]
    currentText: CurrentText
    before: ReadBefore
  },
) {
  if (conflicts.some((conflict) => conflict.subject === "roadmap")) {
    const since = before.roadmaps?.find((each) => each.id === roadmapId)
    const lists: RoadmapLists = {
      families: queryClient.getQueryData(keys.families()),
      categories: queryClient.getQueryData(keys.categories()),
    }
    patchQueryData<readonly Roadmap[]>(queryClient, keys.list(), (roadmaps) =>
      roadmaps.map((each) =>
        each.id === roadmapId
          ? currentText.roadmap(each, conflicts, since, lists)
          : each,
      ),
    )
  }
  if (
    conflicts.some(({ subject }) => subject === "item" || subject === "removal")
  ) {
    patchQueryData<readonly RoadmapItem[]>(
      queryClient,
      keys.items(roadmapId),
      (items) => currentText.items(items, conflicts, before.items),
    )
  }
}

export function patchQueryData<T>(
  queryClient: QueryClient,
  key: QueryKey,
  patch: (data: T) => T,
) {
  const state = queryClient.getQueryState<T>(key)
  if (state?.data === undefined) return
  queryClient.setQueryData<T>(key, patch(state.data), {
    updatedAt: state.dataUpdatedAt,
  })
}
