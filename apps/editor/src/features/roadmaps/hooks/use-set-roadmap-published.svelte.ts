import { createMutation, useQueryClient } from "@tanstack/svelte-query"
import { createSubscriber } from "svelte/reactivity"

import type {
  PublishedStateChange,
  PublishedStateOutcome,
} from "@/domain/roadmap/published-state"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapRepository } from "@/domain/roadmap/roadmap-repository"

import { repositoryInScope } from "../repository-in-scope"
import { useRoadmapRepository } from "../roadmap-repository-context.svelte.ts"
import { useRoadmapScope } from "../roadmap-scope.svelte.ts"
import {
  type CurrentText,
  patchQueryData,
  type ReadBefore,
  readBefore,
  showCurrentText,
} from "./use-publish-roadmap-changes.svelte.ts"
import {
  type RoadmapWriteCall,
  type RoadmapWriteScope,
  useRoadmapWriteSettlement,
} from "./use-roadmap-write-scope.svelte.ts"

/** One publish or unpublish, as the mutation runs it. */
interface SetPublishedCall extends RoadmapWriteCall {
  loaded: Roadmap
  roadmapId: string
  repository: RoadmapRepository | null
  change: PublishedStateChange
}

/** What a publish or unpublish came to, and whether the reads once it settled did. */
export interface SetPublishedResult {
  outcome: PublishedStateOutcome
  readBack: boolean
}

function setPublishedKey(tenantSlug: string | null, roadmapId: string) {
  return ["set-roadmap-published", tenantSlug, roadmapId] as const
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
  loaded: Roadmap | (() => Roadmap),
  { currentText }: { currentText: CurrentText },
) {
  const repository = useRoadmapRepository()
  const queryClient = useQueryClient()
  const scope = useRoadmapScope()
  const getLoaded = typeof loaded === "function" ? loaded : () => loaded
  const getId = () => getLoaded().id
  const onSettled = useRoadmapWriteSettlement(getId)

  const mutation = createMutation<
    PublishedStateOutcome,
    Error,
    SetPublishedCall,
    ReadBefore
  >(() => ({
    mutationKey: setPublishedKey(scope.current, getId()),
    mutationFn: ({
      loaded: target,
      change,
      repository: repo,
    }: SetPublishedCall) =>
      repositoryInScope(repo).setRoadmapPublished(target, change),
    retry: false,
    onMutate: ({ scope: writeScope, roadmapId: id }) =>
      readBefore(queryClient, writeScope.keys, id),
    // Nothing of a session or tenant let go of since it began, as its cache may be the
    // next person's (STY-149 S3).
    onSuccess: (
      outcome,
      { change, scope: { keys, letGo }, roadmapId: id },
      before,
    ) => {
      if (letGo()) return
      const replaceRoadmap = (replace: (roadmap: Roadmap) => Roadmap) => {
        patchQueryData<readonly Roadmap[]>(
          queryClient,
          keys.list(),
          (roadmaps) =>
            roadmaps.map((each) => (each.id === id ? replace(each) : each)),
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
            roadmapId: id,
            conflicts: outcome.conflicts,
            currentText,
            before,
          })
          break
      }
    },
    onSettled,
  }))

  // Counted in the cache, where a write outlives the page that started it (STY-035).
  const cache = queryClient.getMutationCache()
  const subscribeMutations = createSubscriber((update) =>
    cache.subscribe(update),
  )

  return {
    get writing(): boolean {
      subscribeMutations()
      return (
        queryClient.isMutating({
          mutationKey: setPublishedKey(scope.current, getId()),
        }) > 0
      )
    },
    /** Resolves once the write has settled and its reads with it. */
    setPublished: async (
      change: PublishedStateChange,
      writeScope: RoadmapWriteScope,
    ): Promise<SetPublishedResult> => {
      const target = getLoaded()
      const call: SetPublishedCall = {
        loaded: target,
        roadmapId: target.id,
        repository: repository.current,
        change,
        scope: writeScope,
        readBack: false,
      }
      const outcome = await mutation.mutateAsync(call)
      return { outcome, readBack: call.readBack }
    },
  }
}
