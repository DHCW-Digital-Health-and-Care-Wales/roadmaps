import { createMutation, useQueryClient } from "@tanstack/svelte-query"
import { onDestroy } from "svelte"

import {
  leadsForRoadmap,
  type AssignOutcome,
  type Lead,
  type RoadmapAssignments,
  type UnassignOutcome,
} from "@/domain/assignments/roadmap-assignments"
import type { RoadmapAssignmentsRepository } from "@/domain/assignments/roadmap-assignments-repository"
import { heldApiSessionOf } from "@/domain/auth/auth-client"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { useApiAuth } from "@/features/auth/use-api-auth.svelte.ts"
import { useAuth } from "@/features/auth/use-auth.svelte.ts"
import { useTenantPermission } from "@/features/auth/use-tenant-permission.svelte.ts"
import { countChanges } from "@/features/roadmaps/editing/pending-changes"
import { usePendingChangesStore } from "@/features/roadmaps/editing/pending-changes-context.svelte.ts"
import type { PendingChangesStore } from "@/features/roadmaps/editing/pending-changes-store"
import { roadmapKeysFor } from "@/features/roadmaps/hooks/roadmap-queries"
import {
  useWriteStart,
  type WriteStart,
} from "@/features/roadmaps/write-hold/write-hold-context.svelte.ts"
import { isAppError, type AppErrorKind } from "@/lib/errors"

import { assignmentKeysFor } from "./assignment-queries.svelte.ts"
import { useAssignmentsRepository } from "./assignments-repository-context.svelte.ts"

/** Making `lead` a lead of the roadmap, or ending their assignment to it. */
export interface LeadChange {
  readonly kind: "assign" | "unassign"
  readonly lead: Lead
}

/** Why a change didn't land, or may not have (D6). */
type LeadProblem =
  /** The member may no longer lead roadmaps. */
  | { readonly kind: "notEligible"; readonly name: string }
  /** The roadmap or the member is gone, or the person's own membership ended. */
  | { readonly kind: "notFound" }
  /** Its answer was lost twice, or its replay failed on the server. */
  | { readonly kind: "unconfirmed" }
  | { readonly kind: "failed"; readonly error: AppErrorKind }

/** What a change came to, once answered. */
export type LeadResult =
  | { readonly kind: "assigned" | "unassigned"; readonly name: string }
  /**
   * The person unassigned themselves; `discarded` says whether they had pending edits on
   * the roadmap, now gone (D2, D7).
   */
  | { readonly kind: "left"; readonly discarded: boolean }
  | { readonly kind: "problem"; readonly problem: LeadProblem }

/** What a change binds when it starts (D7). */
interface Bound {
  readonly tenantSlug: string
  readonly roadmap: Roadmap
  readonly repository: RoadmapAssignmentsRepository
  readonly store: PendingChangesStore
  readonly scope: WriteStart
  /** The change ends the signed-in person's own assignment. */
  readonly self: boolean
  /** The person may edit every roadmap in the tenant, led or not. */
  readonly editsAny: boolean
}

interface Variables {
  readonly change: LeadChange
  readonly bound: Bound
  /**
   * Hears what the change came to, unless the write was let go: even after the panel
   * that started it has closed, so leaving the roadmap still says so on its page.
   */
  readonly onResult: (result: LeadResult) => void
}

/**
 * Changes to one roadmap's leads (STY-168 S2), one at a time, in `tenantSlug`. Each binds
 * its repository, tenant, pending-edit store and write start when it begins (D7) and
 * settles through the adapter's replay, off the write hold (D6, DEF-015). Once answered,
 * unless its session or tenant was let go meanwhile, it reads the tenant's assignments and
 * roadmaps again (so `canEdit` follows), leaving the items' caches as they are. The person
 * unassigning themselves loses the roadmap's pending edits, only once the API says they
 * are unassigned, and hears so once both reads are back, or have failed (D2, D7). A
 * refusal for permission, or one finding nothing, checks the session too, as the
 * person's role or membership may have changed (D6). A 401 rejects to the query client,
 * which ends the session (ADR-018).
 */
export function useLeadWrite(
  tenantSlug: string | (() => string),
  roadmap: Roadmap | (() => Roadmap),
) {
  const getTenantSlug =
    typeof tenantSlug === "function" ? tenantSlug : () => tenantSlug
  const getRoadmap = typeof roadmap === "function" ? roadmap : () => roadmap

  const client = useQueryClient()
  const repository = useAssignmentsRepository(getTenantSlug)
  const store = usePendingChangesStore()
  const start = useWriteStart()
  const apiAuth = useApiAuth()
  const auth = useAuth()
  const editsAny = useTenantPermission(getTenantSlug, "roadmaps:edit-any")
  let activeTenant = $state<string | null>(null)

  /** Reads the tenant's assignments and roadmaps again, failed or not. */
  async function readAgain(bound: Bound) {
    if (bound.scope.letGo()) return
    await Promise.allSettled([
      client.invalidateQueries({
        queryKey: assignmentKeysFor(bound.tenantSlug),
      }),
      client.invalidateQueries({
        queryKey: roadmapKeysFor(bound.tenantSlug).list(),
      }),
    ])
  }

  /**
   * Takes the roadmap's editing away in the read roadmaps, as the API has just ended the
   * assignment it came from, so the page turns view only even if the read after fails.
   * A read that succeeds replaces it.
   */
  function withdrawEditing({
    tenantSlug: boundTenant,
    roadmap: boundRoadmap,
  }: Bound) {
    client.setQueryData<Roadmap[]>(roadmapKeysFor(boundTenant).list(), (read) =>
      read?.map((each) =>
        each.id === boundRoadmap.id
          ? { ...each, canEdit: false, canPublish: false }
          : each,
      ),
    )
  }

  /** Checks the session, as the person's access may have changed, then reads again. */
  async function recheck(bound: Bound) {
    await apiAuth.refreshSession()
    void readAgain(bound)
  }

  async function assigned(
    lead: Lead,
    { status }: AssignOutcome,
    bound: Bound,
  ): Promise<LeadResult> {
    switch (status) {
      case "assigned":
        void readAgain(bound)
        return { kind: "assigned", name: lead.displayName }
      case "not-eligible":
        void client.invalidateQueries({
          queryKey: assignmentKeysFor(bound.tenantSlug),
        })
        return {
          kind: "problem",
          problem: { kind: "notEligible", name: lead.displayName },
        }
      case "not-found":
        await recheck(bound)
        return { kind: "problem", problem: { kind: "notFound" } }
      case "unconfirmed":
        void readAgain(bound)
        return { kind: "problem", problem: { kind: "unconfirmed" } }
    }
  }

  async function unassigned(
    lead: Lead,
    { status }: UnassignOutcome,
    bound: Bound,
  ): Promise<LeadResult> {
    switch (status) {
      case "unassigned": {
        if (!bound.self) {
          void readAgain(bound)
          return { kind: "unassigned", name: lead.displayName }
        }
        const { id } = bound.roadmap
        const discarded =
          countChanges(bound.store.getSnapshot().changes.get(id)) > 0
        bound.store.discard(id)
        bound.store.clearNotice(id)
        if (!bound.editsAny) withdrawEditing(bound)
        await readAgain(bound)
        return { kind: "left", discarded }
      }
      case "not-found":
        await recheck(bound)
        return { kind: "problem", problem: { kind: "notFound" } }
      case "unconfirmed":
        if (!bound.self) {
          void readAgain(bound)
          return { kind: "problem", problem: { kind: "unconfirmed" } }
        }
        // The person's own: if the read after it no longer names them, it landed, and
        // they left, keeping their pending edits as it wasn't confirmed (D6).
        if (!(await readAfterSaysLeft(lead, bound))) {
          return { kind: "problem", problem: { kind: "unconfirmed" } }
        }
        if (!bound.editsAny) withdrawEditing(bound)
        return { kind: "left", discarded: false }
    }
  }

  /** Whether the assignments, read again now, no longer name `lead` on the roadmap. */
  async function readAfterSaysLeft(lead: Lead, bound: Bound) {
    const key = assignmentKeysFor(bound.tenantSlug)
    const before = client.getQueryState(key)?.dataUpdatedAt ?? 0
    await readAgain(bound)
    const after = client.getQueryState<RoadmapAssignments>(key)
    return (
      !bound.scope.letGo() &&
      after?.data !== undefined &&
      after.dataUpdatedAt > before &&
      !leadsForRoadmap(after.data, bound.roadmap).some(
        (each) => each.personId === lead.personId,
      )
    )
  }

  /** Sends `change`, returning how to handle its answer. */
  async function send(
    { kind, lead }: LeadChange,
    bound: Bound,
  ): Promise<() => Promise<LeadResult>> {
    if (kind === "assign") {
      const outcome = await bound.repository.assignLead(
        bound.roadmap,
        lead.personId,
      )
      return () => assigned(lead, outcome, bound)
    }
    const outcome = await bound.repository.unassignLead(
      bound.roadmap,
      lead.personId,
    )
    return () => unassigned(lead, outcome, bound)
  }

  /** A change the API refused, or that failed, other than for an ended session. */
  async function refused(
    bound: Bound,
    error: AppErrorKind,
  ): Promise<LeadResult> {
    // A refusal finding nothing may come from in front of the API, with no code (D6).
    if (error === "forbidden" || error === "not-found") await recheck(bound)
    else void readAgain(bound)
    return { kind: "problem", problem: { kind: "failed", error } }
  }

  const mutation = createMutation(() => ({
    mutationKey: ["roadmap-assignments-write", getTenantSlug()],
    // An offline send must settle through the adapter, not lock the panel in a queue.
    networkMode: "always" as const,
    gcTime: 0,
    mutationFn: async ({
      change,
      bound,
    }: Variables): Promise<LeadResult | null> => {
      let handle: () => Promise<LeadResult>
      try {
        handle = await send(change, bound)
      } catch (error) {
        // A 401 reaches the query client, which ends the session it was sent in.
        if (!isAppError(error) || error.kind === "unauthenticated") throw error
        handle = () => refused(bound, error.kind)
      }
      // A write let go (a sign-out, another person, the tenant gone) handles nothing.
      return bound.scope.letGo() ? null : await handle()
    },
    // On the mutation, not the call, so a result still lands once the panel has closed.
    onSuccess: (result, { bound, onResult }) => {
      if (result && !bound.scope.letGo()) onResult(result)
    },
    onError: (error, { bound, onResult }) => {
      if (bound.scope.letGo() || !isAppError(error)) return
      onResult({
        kind: "problem",
        problem: { kind: "failed", error: error.kind },
      })
    },
  }))

  onDestroy(() => {
    mutation.reset()
  })

  return {
    /** Starts `change`; `onResult` hears what it came to (see `Variables`). */
    submit: (change: LeadChange, onResult: (result: LeadResult) => void) => {
      const repo = repository.current
      if (!repo) return
      const currentTenant = getTenantSlug()
      const personId = heldApiSessionOf(auth.state)?.personId
      activeTenant = currentTenant
      mutation.mutate({
        change,
        bound: {
          tenantSlug: currentTenant,
          roadmap: getRoadmap(),
          repository: repo,
          store: store.current,
          scope: start(),
          self: change.kind === "unassign" && change.lead.personId === personId,
          editsAny: editsAny.current,
        },
        onResult,
      })
    },
    get busy() {
      return mutation.isPending && activeTenant === getTenantSlug()
    },
  }
}
