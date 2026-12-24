import { useIsMutating, useQueryClient } from "@tanstack/react-query"

import type {
  CategoryChangeOutcome,
  NewCategoryOutcome,
} from "@/domain/roadmap/category-changes"
import type { FamilyOutcome } from "@/domain/roadmap/family-changes"

import { useRoadmapScope } from "../roadmap-scope"
import { useReadBackOrHold, writeAnswer } from "../write-hold/hold-after-write"
import { useWriteStamp } from "../write-hold/write-hold-context"
import type { HoldRead, WriteStamp } from "../write-hold/write-hold-store"
import { invalidateTenantSnapshots } from "./snapshot-queries"

/** A shared list whose entries are written, by what a hold calls one. */
type ListEntryKind = "family" | "category"

/** What a write to a shared list comes to, `saved` once it has landed. */
type ListWriteOutcome =
  FamilyOutcome | NewCategoryOutcome | CategoryChangeOutcome

/**
 * A list write's mutation key in the tab's scope, so the page can tell one is under way
 * there, and a write in one tenant never locks another's list (STY-134 S3).
 */
function useListWriteKey(kind: ListEntryKind) {
  return [`${kind}-write`, useRoadmapScope()] as const
}

/** The scope a list write is made in, for its answer. */
interface ListWriteScope {
  readBackOrHold: ReturnType<typeof useReadBackOrHold>
  since: WriteStamp
  tenantSlug: string | null
}

export interface ListWrite {
  kind: ListEntryKind
  /** What shows the write, read again once it settles. */
  reads: readonly HoldRead[]
  /**
   * Whether it changes an entry, whose name a tenant's saved snapshots show as the list
   * does now: any cached are read again when next shown.
   */
  changesEntry: boolean
}

/**
 * The options every write to a shared list's entry has. Once it settles, whatever its
 * result, `reads` are read again, so the page shows what the data source now holds. Once
 * an entry saved isn't read back, or the answer was lost, the app is held until a Refresh
 * reads it (DEF-015). What it reads and holds is the scope it was made in, though the tab
 * may have moved to another tenant by the time it answers; and it holds nothing once that
 * session or tenant was let go of (STY-134 S3). A write is never retried here: the
 * repository settles a lost answer.
 */
export function useListWriteOptions({ kind, reads, changesEntry }: ListWrite) {
  const mutationKey = useListWriteKey(kind)
  const queryClient = useQueryClient()
  const tenantSlug = useRoadmapScope()
  const readBackOrHold = useReadBackOrHold()
  const stampWrite = useWriteStamp()
  return {
    mutationKey,
    onMutate: (): ListWriteScope => ({
      readBackOrHold,
      since: stampWrite(),
      tenantSlug,
    }),
    onSettled: (
      outcome: ListWriteOutcome | undefined,
      _error: unknown,
      _variables: unknown,
      scope: ListWriteScope | undefined,
    ) => {
      if (changesEntry) {
        void invalidateTenantSnapshots(queryClient, scope?.tenantSlug ?? null)
      }
      return (scope?.readBackOrHold ?? readBackOrHold)(
        { write: kind, reads, since: scope?.since },
        writeAnswer(outcome?.status, "saved"),
      )
    },
  } as const
}

/** Whether a write to the list is under way in the tab's scope. */
export function useListWriting(kind: ListEntryKind): boolean {
  return useIsMutating({ mutationKey: useListWriteKey(kind) }) > 0
}
