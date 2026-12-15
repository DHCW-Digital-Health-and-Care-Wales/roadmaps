import { createMutation, useQueryClient } from "@tanstack/svelte-query"
import { createSubscriber } from "svelte/reactivity"

import type {
  NewRoadmapInput,
  NewRoadmapOutcome,
} from "@/domain/roadmap/new-roadmap"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapRepository } from "@/domain/roadmap/roadmap-repository"
import { assignmentKeysFor } from "@/features/assignments/assignment-queries.svelte.ts"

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
import type { WriteCallbacks } from "./use-roadmap-write-scope.svelte.ts"

/**
 * The add's mutation key in the tab's scope, so the dialog can tell one is under way
 * there, and an add in one tenant never locks another's dialog (STY-129 S3).
 */
function addRoadmapKey(tenantSlug: string | null) {
  return ["add-roadmap", tenantSlug] as const
}

interface AddRoadmapBound extends WriteStart {
  repository: RoadmapRepository | null
  keys: RoadmapKeys
  tenantSlug: string | null
  readBackOrHold: ReadBackOrHold
}

interface AddRoadmapCall {
  input: NewRoadmapInput
  bound: AddRoadmapBound
  /**
   * Runs on the mutation itself (guarded by `bound.letGo()`), so a completed add still
   * opens the new roadmap even if a tenant switch unmounted the dialog mid-flight.
   */
  callbacks?: WriteCallbacks<NewRoadmapOutcome> | undefined
}

/**
 * Adds a roadmap (STY-041), written at once and never retried. A roadmap added joins the
 * cached list at once, keeping the list's age, so its page opens without waiting for a
 * read; items read earlier under its address were a removed roadmap's, and are
 * forgotten. Whatever the write came to, the list is then read again; so are the family
 * and category lists once a choice was no longer listed. Once a roadmap added isn't read
 * back, or the answer was lost, the app is held until a Refresh reads it (DEF-015).
 * Repository, query keys, tenant scope, read-back and write-start are bound synchronously
 * when `mutate` is called, so a tenant switch or discard before microtasks settle can
 * never mix scopes; and it patches, reads, holds and reports nothing once that session or
 * tenant was let go of (STY-129 S3). On the API, which assigns a member who may lead
 * roadmaps to the one they add, the tenant's assignments are read again (STY-168 D7).
 */
export function useAddRoadmap() {
  const repository = useRoadmapRepository()
  const queryClient = useQueryClient()
  const keys = useRoadmapKeys()
  const scope = useRoadmapScope()
  const bindReadBackOrHold = useBindReadBackOrHold()
  const startWrite = useWriteStart()

  const mutation = createMutation<NewRoadmapOutcome, Error, AddRoadmapCall>(
    () => ({
      mutationKey: addRoadmapKey(scope.current),
      mutationFn: ({ input, bound }: AddRoadmapCall) =>
        repositoryInScope(bound.repository).addRoadmap(input),
      retry: false,
      onSuccess: (outcome, { bound, callbacks }) => {
        if (bound.letGo()) return
        if (outcome.status === "added") {
          const { roadmap } = outcome
          queryClient.removeQueries({ queryKey: bound.keys.items(roadmap.id) })
          patchQueryData<readonly Roadmap[]>(
            queryClient,
            bound.keys.list(),
            (roadmaps) => [
              ...roadmaps.filter(({ id }) => id !== roadmap.id),
              roadmap,
            ],
          )
          if (bound.tenantSlug !== null) {
            void queryClient.invalidateQueries({
              queryKey: assignmentKeysFor(bound.tenantSlug),
            })
          }
        } else if (outcome.status === "choice-not-listed") {
          void queryClient.invalidateQueries({
            queryKey: bound.keys.families(),
          })
          void queryClient.invalidateQueries({
            queryKey: bound.keys.categories(),
          })
        }
        callbacks?.onSuccess?.(outcome)
      },
      onError: (error, { bound, callbacks }) => {
        if (bound.letGo()) return
        callbacks?.onError?.(error)
      },
      onSettled: (outcome, error, { bound, callbacks }) => {
        if (bound.letGo()) return
        // Not awaited: the dialog's answer does not wait for the list.
        void bound.readBackOrHold(
          { write: "added", reads: ["roadmaps"], since: bound.since },
          writeAnswer(outcome?.status, "added"),
        )
        callbacks?.onSettled?.(outcome, error)
      },
    }),
  )

  function bindScope(): AddRoadmapBound {
    return {
      repository: repository.current,
      keys: keys.current,
      tenantSlug: scope.current,
      readBackOrHold: bindReadBackOrHold(),
      ...startWrite(),
    }
  }

  return {
    get isPending() {
      return mutation.isPending
    },
    mutate: (
      input: NewRoadmapInput,
      callbacks?: WriteCallbacks<NewRoadmapOutcome>,
    ) => {
      mutation.mutate({ input, bound: bindScope(), callbacks })
    },
    mutateAsync: (
      input: NewRoadmapInput,
      callbacks?: WriteCallbacks<NewRoadmapOutcome>,
    ) => mutation.mutateAsync({ input, bound: bindScope(), callbacks }),
  }
}

/** Whether a roadmap is being added in the tab's scope. */
export function useAddingRoadmap(): { readonly current: boolean } {
  const queryClient = useQueryClient()
  const scope = useRoadmapScope()
  const cache = queryClient.getMutationCache()
  const subscribe = createSubscriber((update) => cache.subscribe(update))
  return {
    get current() {
      subscribe()
      return (
        queryClient.isMutating({
          mutationKey: addRoadmapKey(scope.current),
        }) > 0
      )
    },
  }
}
