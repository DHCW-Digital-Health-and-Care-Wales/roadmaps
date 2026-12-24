import {
  useIsMutating,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query"

import type {
  FamilyEdit,
  FamilyInput,
  FamilyOutcome,
} from "@/domain/roadmap/family-changes"

import { repositoryInScope } from "../repository-in-scope"
import { useRoadmapRepository } from "../roadmap-repository-context"
import { useRoadmapScope } from "../roadmap-scope"
import { useReadBackOrHold, writeAnswer } from "../write-hold/hold-after-write"
import { useWriteStamp } from "../write-hold/write-hold-context"
import type { WriteStamp } from "../write-hold/write-hold-store"
import { invalidateTenantSnapshots } from "./snapshot-queries"

/**
 * A family write's mutation key in the tab's scope, so the page can tell one is under way
 * there, and a write in one tenant never locks another's families (STY-134 S3).
 */
function useFamilyWriteKey() {
  return ["family-write", useRoadmapScope()] as const
}

/** The scope a family write is made in, for its answer. */
interface FamilyWriteScope {
  readBackOrHold: ReturnType<typeof useReadBackOrHold>
  since: WriteStamp
}

/**
 * The options every family write shares. Once it settles, whatever its result, the
 * family list and the roadmaps are read again, so the page shows what the data source now
 * holds (S4). Once a family saved isn't read back, or the answer was lost, the app is held
 * until a Refresh reads it (DEF-015). What it reads and holds is the scope it was made in,
 * though the tab may have moved to another tenant by the time it answers; and it holds
 * nothing once that session or tenant was let go of (STY-134 S3). A write is never
 * retried here: the repository settles a lost answer.
 */
function useFamilyWriteOptions() {
  const mutationKey = useFamilyWriteKey()
  const readBackOrHold = useReadBackOrHold()
  const stampWrite = useWriteStamp()
  return {
    mutationKey,
    onMutate: (): FamilyWriteScope => ({ readBackOrHold, since: stampWrite() }),
    onSettled: (
      outcome: FamilyOutcome | undefined,
      _error: unknown,
      _variables: unknown,
      scope: FamilyWriteScope | undefined,
    ) =>
      (scope?.readBackOrHold ?? readBackOrHold)(
        {
          write: "family",
          reads: ["families", "roadmaps"],
          since: scope?.since,
        },
        writeAnswer(outcome?.status, "saved"),
      ),
  } as const
}

/** Adds a family (STY-029 S2). */
export function useAddFamily() {
  const repository = useRoadmapRepository()
  return useMutation({
    ...useFamilyWriteOptions(),
    mutationFn: (input: FamilyInput) =>
      repositoryInScope(repository).addFamily(input),
  })
}

/**
 * Renames or recolours a family and its roadmaps (STY-029 S4). A tenant's saved snapshots
 * name their family as the list does now, so any cached are read again when next shown.
 */
export function useChangeFamily() {
  const repository = useRoadmapRepository()
  const queryClient = useQueryClient()
  const tenantSlug = useRoadmapScope()
  const { onMutate, onSettled, ...options } = useFamilyWriteOptions()
  return useMutation({
    ...options,
    onMutate: () => ({ ...onMutate(), tenantSlug }),
    onSettled: (outcome, error, edit, scope) => {
      void invalidateTenantSnapshots(queryClient, scope?.tenantSlug ?? null)
      return onSettled(outcome, error, edit, scope)
    },
    mutationFn: (edit: FamilyEdit) =>
      repositoryInScope(repository).changeFamily(edit),
  })
}

/** Whether a family write is under way in the tab's scope. */
export function useFamilyWriting(): boolean {
  return useIsMutating({ mutationKey: useFamilyWriteKey() }) > 0
}
