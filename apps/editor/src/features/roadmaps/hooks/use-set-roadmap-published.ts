import {
  useIsMutating,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query"
import { use } from "react"

import type {
  PublishedStateChange,
  PublishedStateOutcome,
} from "@/domain/roadmap/published-state"
import type { Roadmap } from "@/domain/roadmap/roadmap"

import { repositoryInScope } from "../repository-in-scope"
import { useRoadmapRepository } from "../roadmap-repository-context"
import { RoadmapScopeContext } from "../roadmap-scope"
import { readBackAfterWrite, roadmapPageReads } from "../write-hold/read-back"
import type { ScopeWriteHoldRequest } from "../write-hold/write-hold-context"
import type { WriteStamp } from "../write-hold/write-hold-store"
import type { RoadmapKeys } from "./roadmap-queries"
import {
  type CurrentText,
  patchQueryData,
  readBefore,
  showCurrentText,
} from "./use-publish-roadmap-changes"

/**
 * The scope a publish or unpublish is made in, taken once as it starts (STY-142 S2):
 * the tab may have moved to another tenant by the time it answers.
 */
export interface PublishedStateWriteScope {
  /**
   * The keys its answer patches and reads again (D4): the starting tenant's, which the
   * tenant-named mutation key also keeps, as it resets the observer on a scope change.
   */
  keys: RoadmapKeys
  /** The hold its answer may make (DEF-015), under the tenant it was made in. */
  hold: (request: ScopeWriteHoldRequest) => Promise<void>
  /** When it began, so it holds nothing once that session or tenant is let go of. */
  since: WriteStamp
}

/** One publish or unpublish, as the mutation runs it. */
interface SetPublishedCall {
  change: PublishedStateChange
  scope: PublishedStateWriteScope
  /** Whether the reads once it settled all succeeded: this call's, set as it settles. */
  readBack: boolean
}

/** What a publish or unpublish came to, and whether the reads once it settled did. */
interface SetPublishedResult {
  outcome: PublishedStateOutcome
  readBack: boolean
}

/**
 * The mutation key of a publish or unpublish of the roadmap in the tab's scope, so a
 * write in one tenant never locks a roadmap with the same id in another (STY-142 S2).
 */
function useSetPublishedKey(roadmapId: string) {
  return ["set-roadmap-published", use(RoadmapScopeContext), roadmapId] as const
}

/**
 * Publishes or unpublishes a roadmap, with any pending edits sent (STY-035). The write
 * is never retried. What it came to is put in the cached list at once, keeping the
 * list's age: the roadmap as asked once set, or as it now is once changed, so the page
 * shows it even if reading the list again fails; a refusal of pending edits shows the
 * text it found by `currentText`, as a publish of them does. The roadmap and its items
 * are read again once it settles, whatever its result, and `setPublished` resolves
 * with whether that call's reads all succeeded. What its answer patches and reads is
 * the `scope` it was made in (STY-142 S2). `writing` says whether one is under way for
 * the roadmap in the tab's scope, on any page that started it.
 */
export function useSetRoadmapPublished(
  loaded: Roadmap,
  { currentText }: { currentText: CurrentText },
) {
  const repository = useRoadmapRepository()
  const queryClient = useQueryClient()
  const roadmapId = loaded.id
  const mutationKey = useSetPublishedKey(roadmapId)
  const mutation = useMutation({
    mutationKey,
    mutationFn: ({ change }: SetPublishedCall) =>
      repositoryInScope(repository).setRoadmapPublished(loaded, change),
    retry: false,
    onMutate: ({ scope }) => readBefore(queryClient, scope.keys, roadmapId),
    onSuccess: (outcome, { change, scope: { keys } }, before) => {
      const replaceRoadmap = (replace: (roadmap: Roadmap) => Roadmap) => {
        patchQueryData<readonly Roadmap[]>(
          queryClient,
          keys.list(),
          (roadmaps) =>
            roadmaps.map((each) =>
              each.id === roadmapId ? replace(each) : each,
            ),
        )
      }
      switch (outcome.status) {
        case "set":
          replaceRoadmap((roadmap) => ({
            ...roadmap,
            published: change.published,
          }))
          break
        case "changed":
          replaceRoadmap(() => outcome.roadmap)
          break
        case "refused":
          showCurrentText(queryClient, {
            keys,
            roadmapId,
            conflicts: outcome.conflicts,
            currentText,
            before,
          })
          break
      }
    },
    // The items too: a change of state can change which row with the id is listed.
    onSettled: async (_outcome, _error, call) => {
      call.readBack = await readBackAfterWrite(
        queryClient,
        call.scope.keys,
        roadmapPageReads(roadmapId),
      )
    },
  })
  // Counted in the cache, where a write outlives the page that started it (STY-035).
  const writing = useIsMutating({ mutationKey }) > 0
  const { mutateAsync } = mutation
  return {
    writing,
    /** Resolves once the write has settled and its reads with it. */
    setPublished: async (
      change: PublishedStateChange,
      scope: PublishedStateWriteScope,
    ): Promise<SetPublishedResult> => {
      const call: SetPublishedCall = { change, scope, readBack: false }
      const outcome = await mutateAsync(call)
      return { outcome, readBack: call.readBack }
    },
  }
}
