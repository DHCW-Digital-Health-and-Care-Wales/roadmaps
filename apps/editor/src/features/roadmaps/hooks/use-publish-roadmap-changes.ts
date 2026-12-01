import {
  useMutation,
  useQueryClient,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query"

import { useRef } from "react"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { Conflict, RoadmapChanges } from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"

import { repositoryInScope } from "../repository-in-scope"
import { useRoadmapRepository } from "../roadmap-repository-context"
import { useRoadmapKeys } from "../roadmap-scope"
import { readBackAfterWrite, roadmapPageReads } from "../write-hold/read-back"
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
 * Publishes one roadmap's changes (ADR-012). A publish is never retried; whatever its
 * result, the roadmap and its items are read again before it settles, so the page shows
 * what the data source now holds, and `readBack` then tells whether both succeeded. A
 * refusal first shows the text it found by `currentText`, so the page shows it even if
 * that read fails.
 */
export function usePublishRoadmapChanges(
  roadmapId: string,
  { currentText }: { currentText?: CurrentText } = {},
) {
  const repository = useRoadmapRepository()
  const queryClient = useQueryClient()
  const keys = useRoadmapKeys()
  const { readAgain, readBack } = useReadAgain(roadmapId)
  const mutation = useMutation({
    mutationFn: (changes: RoadmapChanges) =>
      repositoryInScope(repository).publishRoadmapChanges(roadmapId, changes),
    retry: false,
    onMutate: () => readBefore(queryClient, keys, roadmapId),
    onSuccess: (outcome, _changes, before) => {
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
    onSettled: readAgain,
  })
  return { ...mutation, readBack }
}

/**
 * Reads what the roadmap's page shows again once a write has answered, and tells, by the
 * `readBack` it returns, whether all of it read, for the write that last settled
 * (`readBackAfterWrite`).
 */
export function useReadAgain(roadmapId: string) {
  const queryClient = useQueryClient()
  const keys = useRoadmapKeys()
  const readRef = useRef(true)
  return {
    readAgain: async () => {
      readRef.current = await readBackAfterWrite(
        queryClient,
        keys,
        roadmapPageReads(roadmapId),
      )
    },
    readBack: () => readRef.current,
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
