import {
  useMutation,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query"
import { useEffect } from "react"

import { heldApiSessionOf, type ApiAuthClient } from "@/domain/auth/auth-client"
import {
  leadsForRoadmap,
  type AssignOutcome,
  type Lead,
  type RoadmapAssignments,
  type UnassignOutcome,
  type UnconfirmedAssignment,
} from "@/domain/assignments/roadmap-assignments"
import type { RoadmapAssignmentsRepository } from "@/domain/assignments/roadmap-assignments-repository"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { useApiAuth } from "@/features/auth/use-api-auth"
import { useAuth } from "@/features/auth/use-auth"
import { useTenantPermission } from "@/features/auth/use-tenant-permission"
import { useHeldState } from "@/features/roadmaps/editing/held-state-context"
import { countChanges } from "@/features/roadmaps/editing/pending-changes"
import { usePendingChangesStore } from "@/features/roadmaps/editing/pending-changes-context"
import type { PendingChangesStore } from "@/features/roadmaps/editing/pending-changes-store"
import type { ScratchSyncRegistry } from "@/features/roadmaps/editing/scratch-sync-registry"
import { roadmapKeysFor } from "@/features/roadmaps/hooks/roadmap-queries"
import {
  useWriteStart,
  type WriteStart,
} from "@/features/roadmaps/write-hold/write-hold-context"
import { type AppErrorKind, isAccessRefusal, isAppError } from "@/lib/errors"

import { assignmentKeysFor } from "./assignment-queries"
import { useAssignmentsRepository } from "./assignments-repository-context"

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
  /** Nothing confirmed it: it may have landed. */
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
  readonly scratchSync: ScratchSyncRegistry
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

interface LeadWriteDeps {
  readonly client: QueryClient
  readonly auth: ApiAuthClient
}

/** Reads the tenant's assignments and roadmaps again, failed or not. */
async function readAgain({ client }: LeadWriteDeps, bound: Bound) {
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
 * Fallback when the read after a self-unassignment brought no fresh roadmap list: takes
 * editing and scratch presence away in the cached list so the page turns view only.
 */
function withdrawEditing(
  { client }: LeadWriteDeps,
  { tenantSlug, roadmap }: Bound,
) {
  client.setQueryData<Roadmap[]>(roadmapKeysFor(tenantSlug).list(), (read) =>
    read?.map((each) =>
      each.id === roadmap.id
        ? { ...each, canEdit: false, canPublish: false, hasScratch: false }
        : each,
    ),
  )
}

/** Checks the session, as the person's access may have changed, then reads again. */
async function recheck(deps: LeadWriteDeps, bound: Bound) {
  await deps.auth.refreshSession()
  void readAgain(deps, bound)
}

/**
 * Re-reads the tenant's assignments and roadmaps and returns only data updated by this
 * read (never stale pre-read cache entries, STY-198 S3), told by each entry's update
 * count: its time is the device's clock, which can stand still or step back between two
 * reads (DEF-074).
 */
async function readAgainFresh(deps: LeadWriteDeps, bound: Bound) {
  const { client } = deps
  const assignmentsKey = assignmentKeysFor(bound.tenantSlug)
  const listKey = roadmapKeysFor(bound.tenantSlug).list()
  const beforeAssignments =
    client.getQueryState(assignmentsKey)?.dataUpdateCount ?? 0
  const beforeList = client.getQueryState(listKey)?.dataUpdateCount ?? 0
  await readAgain(deps, bound)
  if (bound.scope.letGo()) return { letGo: true as const }
  const assignmentsState =
    client.getQueryState<RoadmapAssignments>(assignmentsKey)
  const listState = client.getQueryState<readonly Roadmap[]>(listKey)
  return {
    letGo: false as const,
    assignments:
      assignmentsState?.data !== undefined &&
      assignmentsState.dataUpdateCount > beforeAssignments
        ? assignmentsState.data
        : undefined,
    roadmap:
      listState?.data !== undefined && listState.dataUpdateCount > beforeList
        ? listState.data.find((each) => each.id === bound.roadmap.id)
        : undefined,
  }
}

function discardLostEditAccess(
  deps: LeadWriteDeps,
  bound: Bound,
  hasFreshRoadmap: boolean,
): boolean {
  const { id } = bound.roadmap
  const discarded = countChanges(bound.store.getSnapshot().changes.get(id)) > 0
  // Detach before local discard so zero DELETE .../scratch is sent (the server
  // already deleted the person's scratch when access ended, STY-186 D15).
  bound.scratchSync.detachRoadmap(bound.tenantSlug, id)
  bound.store.discard(id)
  bound.store.clearNotice(id)
  if (!hasFreshRoadmap) withdrawEditing(deps, bound)
  return discarded
}

async function settleSelfUnassigned(
  deps: LeadWriteDeps,
  bound: Bound,
): Promise<LeadResult> {
  const fresh = await readAgainFresh(deps, bound)
  if (fresh.letGo) return { kind: "left", discarded: false }
  // Prefer the server's fresh `canEdit` answer over session-cached `editsAny`, so
  // mid-session promotions and demotions stay truthful (STY-198 S3); fall back to
  // `bound.editsAny` only when the re-read fails or has no active observer.
  const keepsEditing = fresh.roadmap?.canEdit ?? bound.editsAny
  const discarded = keepsEditing
    ? false
    : discardLostEditAccess(deps, bound, fresh.roadmap !== undefined)
  return { kind: "left", discarded }
}

async function settleUnconfirmedSelfUnassigned(
  deps: LeadWriteDeps,
  lead: Lead,
  bound: Bound,
): Promise<LeadResult> {
  // The person's own: if the read after it no longer names them, it landed, and
  // they left, keeping their pending edits as it wasn't confirmed (D6).
  const fresh = await readAgainFresh(deps, bound)
  if (
    fresh.letGo ||
    fresh.assignments === undefined ||
    leadsForRoadmap(fresh.assignments, bound.roadmap).some(
      (each) => each.personId === lead.personId,
    )
  ) {
    return { kind: "problem", problem: { kind: "unconfirmed" } }
  }
  // If a fresh roadmap list arrived it already carries the server's `canEdit`;
  // fall back to `withdrawEditing` only when no fresh list arrived and `!editsAny`.
  if (fresh.roadmap === undefined && !bound.editsAny) {
    withdrawEditing(deps, bound)
  }
  return { kind: "left", discarded: false }
}

/** A change nothing confirmed, checking the session first if its replay was refused. */
async function settleUnconfirmed(
  deps: LeadWriteDeps,
  lead: Lead,
  { replayRefused }: UnconfirmedAssignment,
  bound: Bound,
): Promise<LeadResult> {
  if (replayRefused) await deps.auth.refreshSession()
  if (bound.self) return settleUnconfirmedSelfUnassigned(deps, lead, bound)
  void readAgain(deps, bound)
  return { kind: "problem", problem: { kind: "unconfirmed" } }
}

async function settleAssigned(
  deps: LeadWriteDeps,
  lead: Lead,
  outcome: AssignOutcome,
  bound: Bound,
): Promise<LeadResult> {
  switch (outcome.status) {
    case "assigned":
      void readAgain(deps, bound)
      return { kind: "assigned", name: lead.displayName }
    case "not-eligible":
      void deps.client.invalidateQueries({
        queryKey: assignmentKeysFor(bound.tenantSlug),
      })
      return {
        kind: "problem",
        problem: { kind: "notEligible", name: lead.displayName },
      }
    case "not-found":
      await recheck(deps, bound)
      return { kind: "problem", problem: { kind: "notFound" } }
    case "unconfirmed":
      return settleUnconfirmed(deps, lead, outcome, bound)
  }
}

async function settleUnassigned(
  deps: LeadWriteDeps,
  lead: Lead,
  outcome: UnassignOutcome,
  bound: Bound,
): Promise<LeadResult> {
  switch (outcome.status) {
    case "unassigned":
      if (bound.self) return settleSelfUnassigned(deps, bound)
      void readAgain(deps, bound)
      return { kind: "unassigned", name: lead.displayName }
    case "not-found":
      await recheck(deps, bound)
      return { kind: "problem", problem: { kind: "notFound" } }
    case "unconfirmed":
      return settleUnconfirmed(deps, lead, outcome, bound)
  }
}

/** Sends `change`, returning how to handle its answer. */
async function sendLeadChange(
  deps: LeadWriteDeps,
  { kind, lead }: LeadChange,
  bound: Bound,
): Promise<() => Promise<LeadResult>> {
  if (kind === "assign") {
    const outcome = await bound.repository.assignLead(
      bound.roadmap,
      lead.personId,
    )
    return () => settleAssigned(deps, lead, outcome, bound)
  }
  const outcome = await bound.repository.unassignLead(
    bound.roadmap,
    lead.personId,
  )
  return () => settleUnassigned(deps, lead, outcome, bound)
}

/** A change the API refused, or that failed, other than for an ended session. */
async function settleRefusedLeadChange(
  deps: LeadWriteDeps,
  bound: Bound,
  error: AppErrorKind,
): Promise<LeadResult> {
  // A refusal finding nothing may come from in front of the API, with no code (D6).
  if (isAccessRefusal(error)) await recheck(deps, bound)
  else void readAgain(deps, bound)
  return { kind: "problem", problem: { kind: "failed", error } }
}

/**
 * Changes to one roadmap's leads (STY-168 S2), one at a time, in `tenantSlug`. Each binds
 * its repository, tenant, pending-edit store and write start when it begins (D7) and
 * settles through the adapter's replay, off the write hold (D6, DEF-015). Once answered,
 * unless its session or tenant was let go meanwhile, it reads the tenant's assignments and
 * roadmaps again (so `canEdit` follows), leaving the items' caches as they are. The person
 * unassigning themselves loses the roadmap's pending edits only once the API says they
 * are unassigned and the re-read (or `editsAny` as fallback) shows their edit access
 * ended, and hears so once both reads are back, or have failed (D2, D7, STY-198 S3). A
 * refusal for permission, or one finding nothing, checks the session too, a replay's
 * included, as the person's role or membership may have changed (D6, CHO-143 S1). A 401
 * rejects to the query client, which ends the session (ADR-018).
 */
export function useLeadWrite(tenantSlug: string, roadmap: Roadmap) {
  const client = useQueryClient()
  const repository = useAssignmentsRepository(tenantSlug)
  const store = usePendingChangesStore()
  const { scratchSync } = useHeldState()
  const start = useWriteStart()
  const auth = useApiAuth()
  const personId = heldApiSessionOf(useAuth().state)?.personId
  const editsAny = useTenantPermission(tenantSlug, "roadmaps:edit-any")
  const deps: LeadWriteDeps = { client, auth }

  const { mutate, isPending, reset } = useMutation({
    mutationKey: ["roadmap-assignments-write", tenantSlug],
    gcTime: 0,
    mutationFn: async ({
      change,
      bound,
    }: Variables): Promise<LeadResult | null> => {
      let handle: () => Promise<LeadResult>
      try {
        handle = await sendLeadChange(deps, change, bound)
      } catch (error) {
        // A 401 reaches the query client, which ends the session it was sent in.
        if (!isAppError(error) || error.kind === "unauthenticated") throw error
        // Hoisted out of the closure: React Compiler bails out on capturing a catch binding.
        const { kind } = error
        handle = () => settleRefusedLeadChange(deps, bound, kind)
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
  })
  useEffect(() => reset, [reset])

  return {
    /** Starts `change`; `onResult` hears what it came to (see `Variables`). */
    submit: (change: LeadChange, onResult: (result: LeadResult) => void) => {
      if (!repository) return
      mutate({
        change,
        bound: {
          tenantSlug,
          roadmap,
          repository,
          store,
          scratchSync,
          scope: start(),
          self: change.kind === "unassign" && change.lead.personId === personId,
          editsAny,
        },
        onResult,
      })
    },
    busy: isPending,
  }
}
