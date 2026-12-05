import { useIsMutating, useMutation } from "@tanstack/react-query"
import { use } from "react"

import type {
  FamilyEdit,
  FamilyInput,
  FamilyOutcome,
} from "@/domain/roadmap/family-changes"

import { repositoryInScope } from "../repository-in-scope"
import { useRoadmapRepository } from "../roadmap-repository-context"
import { RoadmapScopeContext } from "../roadmap-scope"
import { useReadBackOrHold, writeAnswer } from "../write-hold/hold-after-write"
import { useWriteStamp } from "../write-hold/write-hold-context"
import type { WriteStamp } from "../write-hold/write-hold-store"

/**
 * A family write's mutation key in the tab's scope, so the page can tell one is under way
 * there, and a write in one tenant never locks another's families (STY-134 S3).
 */
function useFamilyWriteKey() {
  return ["family-write", use(RoadmapScopeContext)] as const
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
 * retried.
 */
function useFamilyWriteOptions() {
  const mutationKey = useFamilyWriteKey()
  const readBackOrHold = useReadBackOrHold()
  const stampWrite = useWriteStamp()
  return {
    mutationKey,
    retry: false,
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

/** Renames or recolours a family and its roadmaps (STY-029 S4). */
export function useChangeFamily() {
  const repository = useRoadmapRepository()
  return useMutation({
    ...useFamilyWriteOptions(),
    mutationFn: (edit: FamilyEdit) =>
      repositoryInScope(repository).changeFamily(edit),
  })
}

/** Whether a family write is under way in the tab's scope. */
export function useFamilyWriting(): boolean {
  return useIsMutating({ mutationKey: useFamilyWriteKey() }) > 0
}
