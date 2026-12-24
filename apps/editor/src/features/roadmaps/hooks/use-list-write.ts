import { useIsMutating, useQueryClient } from "@tanstack/react-query"

import type { Category } from "@/domain/roadmap/category"
import type {
  CategoryChangeOutcome,
  NewCategoryOutcome,
} from "@/domain/roadmap/category-changes"
import type { FamilyOutcome } from "@/domain/roadmap/family-changes"
import type { Organisation } from "@/domain/roadmap/organisation"
import type {
  NewOrganisationOutcome,
  OrganisationChangeOutcome,
} from "@/domain/roadmap/organisation-changes"
import type {
  RetirementOutcome,
  TenantListsAdminRepository,
} from "@/domain/roadmap/tenant-lists-admin-repository"

import { useListsAdminRepository } from "../lists-admin-repository-context"
import { useRoadmapScope } from "../roadmap-scope"
import { useReadBackOrHold, writeAnswer } from "../write-hold/hold-after-write"
import { useWriteStamp } from "../write-hold/write-hold-context"
import type { HoldRead, WriteStamp } from "../write-hold/write-hold-store"
import { invalidateTenantSnapshots } from "./snapshot-queries"

/** A shared list whose entries are written, by what a hold calls one. */
type ListEntryKind = "family" | "category" | "organisation"

/** What a write to a shared list comes to, `saved` once it has landed. */
type ListWriteOutcome =
  | FamilyOutcome
  | NewCategoryOutcome
  | CategoryChangeOutcome
  | NewOrganisationOutcome
  | OrganisationChangeOutcome
  | RetirementOutcome<Category | Organisation>

/**
 * A list write's mutation key in the tab's scope, so the page can tell one is under way
 * there, and a write in one tenant never locks another's list (STY-134 S3).
 */
function useListWriteKey(kind: ListEntryKind) {
  return [`${kind}-write`, useRoadmapScope()] as const
}

/** The scope a list write is made in, for its answer. */
export interface ListWriteScope {
  readBackOrHold: ReturnType<typeof useReadBackOrHold>
  since: WriteStamp
  tenantSlug: string | null
}

export interface ListWrite {
  kind: ListEntryKind
  /** What shows the write, read again once it settles. */
  reads: readonly HoldRead[]
  /**
   * Whether the tenant's saved snapshots, which show each entry as the list does now, are
   * read again when next shown.
   */
  marksSnapshots: boolean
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
export function useListWriteOptions({
  kind,
  reads,
  marksSnapshots,
}: ListWrite) {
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
      if (marksSnapshots) {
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

/** The tenant's lists admin repository, for a write no list offers without one. */
export function useListsAdmin(): () => TenantListsAdminRepository {
  const admin = useListsAdminRepository(useRoadmapScope())
  return () => {
    if (admin === null) {
      throw new Error("No lists admin repository is in the tab's scope")
    }
    return admin
  }
}
