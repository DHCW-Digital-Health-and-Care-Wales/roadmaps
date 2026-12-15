import { createMutation, useQueryClient } from "@tanstack/svelte-query"

import type { MatchOutcome } from "@/domain/roadmap/list-match"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapRepository } from "@/domain/roadmap/roadmap-repository"

import { repositoryInScope } from "../repository-in-scope"
import { useRoadmapRepository } from "../roadmap-repository-context.svelte.ts"
import { useRoadmapKeys, useRoadmapScope } from "../roadmap-scope.svelte.ts"
import {
  type ReadBackOrHold,
  useBindReadBackOrHold,
  writeAnswer,
} from "../write-hold/hold-after-write.svelte.ts"
import {
  useWriteStart,
  type WriteStart,
} from "../write-hold/write-hold-context.svelte.ts"
import type { RoadmapKeys } from "./roadmap-queries"
import { patchQueryData } from "./use-publish-roadmap-changes.svelte.ts"
import {
  guardWriteCallbacks,
  type WriteCallbacks,
} from "./use-roadmap-write-scope.svelte.ts"

interface MatchRoadmapBound extends WriteStart {
  repository: RoadmapRepository | null
  keys: RoadmapKeys
  readBackOrHold: ReadBackOrHold
}

interface MatchRoadmapCall {
  loaded: Roadmap
  bound: MatchRoadmapBound
}

/**
 * Makes a roadmap's copied family and category cells match the lists (STY-030). The
 * write is never retried. A refusal returns the roadmap as it now is, which is put in
 * the cached list at once (keeping the list's age, so it still reads as stale), so the
 * page shows it even if reading the list again fails (S4); the roadmaps are then read
 * again once it settles, whatever its result. Once a match isn't read back, or the
 * answer was lost, the app is held until a Refresh reads it (DEF-015). Pending edits
 * are untouched. Repository, query keys, read-back and write-start are bound
 * synchronously when `mutate` is called, so a tenant switch or discard before microtasks
 * settle can never mix scopes.
 */
export function useMatchRoadmap() {
  const repository = useRoadmapRepository()
  const queryClient = useQueryClient()
  const keys = useRoadmapKeys()
  const scope = useRoadmapScope()
  const bindReadBackOrHold = useBindReadBackOrHold()
  const startWrite = useWriteStart()

  const mutation = createMutation<MatchOutcome, Error, MatchRoadmapCall>(
    () => ({
      mutationKey: ["match-roadmap", scope.current] as const,
      mutationFn: ({ loaded, bound }: MatchRoadmapCall) =>
        repositoryInScope(bound.repository).matchRoadmapToLists(loaded),
      retry: false,
      onSuccess: (outcome, { bound }) => {
        if (bound.letGo()) return
        if (outcome.status !== "changed") return
        patchQueryData<readonly Roadmap[]>(
          queryClient,
          bound.keys.list(),
          (roadmaps) =>
            roadmaps.map((roadmap) =>
              roadmap.id === outcome.roadmap.id ? outcome.roadmap : roadmap,
            ),
        )
      },
      onSettled: (outcome, _error, { bound }) => {
        if (bound.letGo()) return
        return bound.readBackOrHold(
          { write: "matched", reads: ["roadmaps"], since: bound.since },
          writeAnswer(outcome?.status, "matched"),
        )
      },
    }),
  )

  function bindScope(): MatchRoadmapBound {
    return {
      repository: repository.current,
      keys: keys.current,
      readBackOrHold: bindReadBackOrHold(),
      ...startWrite(),
    }
  }

  return {
    get isPending() {
      return mutation.isPending
    },
    mutate: (loaded: Roadmap, callbacks?: WriteCallbacks<MatchOutcome>) => {
      const bound = bindScope()
      mutation.mutate({ loaded, bound }, guardWriteCallbacks(bound, callbacks))
    },
    mutateAsync: (
      loaded: Roadmap,
      callbacks?: WriteCallbacks<MatchOutcome>,
    ) => {
      const bound = bindScope()
      return mutation.mutateAsync(
        { loaded, bound },
        guardWriteCallbacks(bound, callbacks),
      )
    },
  }
}
