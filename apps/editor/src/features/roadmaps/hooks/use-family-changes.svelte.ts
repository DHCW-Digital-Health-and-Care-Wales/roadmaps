import { createMutation, useQueryClient } from "@tanstack/svelte-query"
import { createSubscriber } from "svelte/reactivity"

import type {
  FamilyEdit,
  FamilyInput,
  FamilyOutcome,
} from "@/domain/roadmap/family-changes"
import type { RoadmapRepository } from "@/domain/roadmap/roadmap-repository"

import { repositoryInScope } from "../repository-in-scope"
import { useRoadmapRepository } from "../roadmap-repository-context.svelte.ts"
import { useRoadmapScope } from "../roadmap-scope.svelte.ts"
import {
  type ReadBackOrHold,
  useBindReadBackOrHold,
  writeAnswer,
} from "../write-hold/hold-after-write.svelte.ts"
import {
  useWriteStart,
  type WriteStart,
} from "../write-hold/write-hold-context.svelte.ts"
import {
  guardWriteCallbacks,
  type WriteCallbacks,
} from "./use-roadmap-write-scope.svelte.ts"

/**
 * A family write's mutation key in the tab's scope, so the page can tell one is under way
 * there, and a write in one tenant never locks another's families (STY-134 S3).
 */
function familyWriteKey(tenantSlug: string | null) {
  return ["family-write", tenantSlug] as const
}

/** The scope a family write binds synchronously when started. */
interface FamilyWriteBound extends WriteStart {
  repository: RoadmapRepository | null
  readBackOrHold: ReadBackOrHold
}

interface FamilyWriteCall<Input> {
  input: Input
  bound: FamilyWriteBound
}

/**
 * Shared mutation wrapper for every family write. Repository, read-back and write-start
 * are bound synchronously when `mutate` is called, so a tenant switch or discard before
 * microtasks settle can never mix scopes. Once it settles, whatever its result, the
 * family list and the roadmaps are read again, so the page shows what the data source now
 * holds (S4). Once a family saved isn't read back, or the answer was lost, the app is
 * held until a Refresh reads it (DEF-015). What it reads and holds is the scope it was
 * made in, though the tab may have moved to another tenant by the time it answers; and it
 * holds and reports nothing once that session or tenant was let go of (STY-134 S3). A
 * write is never retried.
 */
function useFamilyWrite<Input>(
  write: (repo: RoadmapRepository, input: Input) => Promise<FamilyOutcome>,
) {
  const repository = useRoadmapRepository()
  const scope = useRoadmapScope()
  const bindReadBackOrHold = useBindReadBackOrHold()
  const startWrite = useWriteStart()

  const mutation = createMutation<FamilyOutcome, Error, FamilyWriteCall<Input>>(
    () => ({
      mutationKey: familyWriteKey(scope.current),
      mutationFn: ({ input, bound }: FamilyWriteCall<Input>) =>
        write(repositoryInScope(bound.repository), input),
      retry: false,
      onSettled: (outcome, _error, { bound }) => {
        if (bound.letGo()) return
        return bound.readBackOrHold(
          {
            write: "family",
            reads: ["families", "roadmaps"],
            since: bound.since,
          },
          writeAnswer(outcome?.status, "saved"),
        )
      },
    }),
  )

  function bindScope(): FamilyWriteBound {
    return {
      repository: repository.current,
      readBackOrHold: bindReadBackOrHold(),
      ...startWrite(),
    }
  }

  return {
    get isPending() {
      return mutation.isPending
    },
    mutate: (input: Input, callbacks?: WriteCallbacks<FamilyOutcome>) => {
      const bound = bindScope()
      mutation.mutate({ input, bound }, guardWriteCallbacks(bound, callbacks))
    },
    mutateAsync: (input: Input, callbacks?: WriteCallbacks<FamilyOutcome>) => {
      const bound = bindScope()
      return mutation.mutateAsync(
        { input, bound },
        guardWriteCallbacks(bound, callbacks),
      )
    },
  }
}

/** Adds a family (STY-029 S2). */
export function useAddFamily() {
  return useFamilyWrite<FamilyInput>((repo, input) => repo.addFamily(input))
}

/** Renames or recolours a family and its roadmaps (STY-029 S4). */
export function useChangeFamily() {
  return useFamilyWrite<FamilyEdit>((repo, edit) => repo.changeFamily(edit))
}

/** Whether a family write is under way in the tab's scope. */
export function useFamilyWriting(): { readonly current: boolean } {
  const queryClient = useQueryClient()
  const scope = useRoadmapScope()
  const cache = queryClient.getMutationCache()
  const subscribe = createSubscriber((update) => cache.subscribe(update))
  return {
    get current() {
      subscribe()
      return (
        queryClient.isMutating({
          mutationKey: familyWriteKey(scope.current),
        }) > 0
      )
    },
  }
}
