import {
  useMutation,
  useQueryClient,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query"

import { use } from "react"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import type {
  Conflict,
  PublishOutcome,
  RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"

import { repositoryInScope } from "../repository-in-scope"
import { useRoadmapRepository } from "../roadmap-repository-context"
import { RoadmapScopeContext, useRoadmapKeys } from "../roadmap-scope"
import { readBackAfterWrite, roadmapPageReads } from "../write-hold/read-back"
import {
  type ScopeWriteHoldRequest,
  useWriteHold,
  useWriteStart,
  type WriteStart,
} from "../write-hold/write-hold-context"
import type { RoadmapKeys } from "./roadmap-queries"
import type { RoadmapLists } from "./use-roadmap-lists"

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

/**
 * The scope a write from a roadmap's page is made in, taken once as it starts (STY-142
 * S2, STY-149 S3): the tab may have moved to another tenant by the time it answers.
 */
export interface RoadmapWriteScope extends WriteStart {
  /**
   * The keys its answer patches and reads again (STY-142 D4): the starting tenant's,
   * which a tenant-named mutation key also keeps, as it resets the observer on a scope
   * change.
   */
  keys: RoadmapKeys
  /** The hold its answer may make (DEF-015), under the tenant it was made in. */
  hold: (request: ScopeWriteHoldRequest) => Promise<void>
}

/**
 * Takes the scope of a write from a roadmap's page as it starts: the tab's keys and hold,
 * when it began, and whether that session or tenant has been let go of since.
 */
export function useRoadmapWriteScope(): () => RoadmapWriteScope {
  const keys = useRoadmapKeys()
  const hold = useWriteHold()
  const startWrite = useWriteStart()
  return () => ({ keys, hold, ...startWrite() })
}

/** One publish of a roadmap's changes, as the mutation runs it. */
interface PublishCall {
  changes: RoadmapChanges
  scope: RoadmapWriteScope
  /** Whether the reads once it settled all succeeded: this call's, set as it settles. */
  readBack: boolean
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
  roadmapId: string,
  { currentText }: { currentText?: CurrentText } = {},
) {
  const repository = useRoadmapRepository()
  const queryClient = useQueryClient()
  const mutationKey = [
    "publish-roadmap-changes",
    use(RoadmapScopeContext),
    roadmapId,
  ] as const
  const { mutateAsync } = useMutation({
    mutationKey,
    mutationFn: ({ changes }: PublishCall) =>
      repositoryInScope(repository).publishRoadmapChanges(roadmapId, changes),
    retry: false,
    onMutate: ({ scope }) => readBefore(queryClient, scope.keys, roadmapId),
    // Nothing of a session or tenant let go of since it began, as its cache may be the
    // next person's (STY-149 S3).
    onSuccess: (outcome, { scope: { keys, letGo } }, before) => {
      if (letGo()) return
      if (outcome.status === "refused" && currentText) {
        showCurrentText(queryClient, {
          keys,
          roadmapId,
          conflicts: outcome.conflicts,
          currentText,
          before,
        })
      }
    },
    onSettled: async (_outcome, _error, call) => {
      if (call.scope.letGo()) return
      call.readBack = await readBackAfterWrite(
        queryClient,
        call.scope.keys,
        roadmapPageReads(roadmapId),
      )
    },
  })
  return {
    /** Resolves once the publish has settled and its reads with it. */
    publish: async (
      changes: RoadmapChanges,
      scope: RoadmapWriteScope,
    ): Promise<PublishResult> => {
      const call: PublishCall = { changes, scope, readBack: false }
      const outcome = await mutateAsync(call)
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
