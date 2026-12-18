import {
  useIsMutating,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query"

import type {
  PublishedStateChange,
  PublishedStateOutcome,
} from "@/domain/roadmap/published-state"
import type { Roadmap } from "@/domain/roadmap/roadmap"

import { repositoryInScope } from "../repository-in-scope"
import { useRoadmapRepository } from "../roadmap-repository-context"
import { useRoadmapScope } from "../roadmap-scope"
import {
  type CurrentText,
  patchQueryData,
  readBefore,
  showCurrentText,
} from "./use-publish-roadmap-changes"
import {
  type RoadmapWriteCall,
  type RoadmapWriteScope,
  useRoadmapWriteSettlement,
} from "./use-roadmap-write-scope"

/** One publish or unpublish, as the mutation runs it. */
interface SetPublishedCall extends RoadmapWriteCall {
  change: PublishedStateChange
  /** Freshly read roadmap overriding the closure's `loaded` (e.g. after uncertain save). */
  target?: Roadmap | undefined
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
  return ["set-roadmap-published", useRoadmapScope(), roadmapId] as const
}

/**
 * Updates a cached roadmap once a publish or unpublish settles as `"set"`. Unpublishing
 * in API mode also clears `draftStatus.publication` and `hasUnpublishedChanges` so the
 * header shows `3A4` immediately before read-back settles or under `WriteHold` (STY-228).
 */
function asSet(roadmap: Roadmap, published: boolean): Roadmap {
  if (roadmap.draftStatus === undefined || published) {
    return { ...roadmap, published }
  }
  return {
    ...roadmap,
    published,
    draftStatus: {
      ...roadmap.draftStatus,
      publication: null,
      hasUnpublishedChanges: false,
    },
  }
}

/**
 * Publishes or unpublishes a roadmap, with any pending edits sent (STY-035). The write
 * is never retried. What it came to is put in the cached list at once, keeping the
 * list's age: the roadmap as asked once set (clearing API `draftStatus.publication` and
 * `hasUnpublishedChanges` on unpublish, STY-228), or as it now is once changed, so the
 * page shows it even if reading the list again fails; a refusal of pending edits shows
 * the text it found by `currentText`, as a publish of them does. The roadmap and its
 * items are read again once it settles, whatever its result, and `setPublished` resolves
 * with whether that call's reads all succeeded. What its answer patches and reads is the
 * `scope` it was made in (STY-142 S2). `writing` says whether one is under way for the
 * roadmap in the tab's scope, on any page that started it.
 */
export function useSetRoadmapPublished(
  loaded: Roadmap,
  { currentText }: { currentText: CurrentText },
) {
  const repository = useRoadmapRepository()
  const queryClient = useQueryClient()
  const roadmapId = loaded.id
  const onSettled = useRoadmapWriteSettlement(roadmapId)
  const mutationKey = useSetPublishedKey(roadmapId)
  const mutation = useMutation({
    mutationKey,
    mutationFn: ({ change, target }: SetPublishedCall) =>
      repositoryInScope(repository).setRoadmapPublished(
        target ?? loaded,
        change,
      ),
    retry: false,
    onMutate: ({ scope }) => readBefore(queryClient, scope.keys, roadmapId),
    // Nothing of a session or tenant let go of since it began, as its cache may be the
    // next person's (STY-149 S3).
    onSuccess: (outcome, { change, scope: { keys, letGo } }, before) => {
      if (letGo()) return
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
          replaceRoadmap((roadmap) => asSet(roadmap, change.published))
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
    onSettled,
  })
  // Counted in the cache, where a write outlives the page that started it (STY-035).
  const writing = useIsMutating({ mutationKey }) > 0
  const { mutateAsync } = mutation
  return {
    writing,
    /** Resolves once the write has settled and its reads with it. */
    setPublished: async (
      change: PublishedStateChange,
      scope: RoadmapWriteScope,
      target?: Roadmap,
    ): Promise<SetPublishedResult> => {
      const call: SetPublishedCall = { change, scope, target, readBack: false }
      const outcome = await mutateAsync(call)
      return { outcome, readBack: call.readBack }
    },
  }
}
