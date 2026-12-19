import type { RefetchOptions } from "@tanstack/react-query"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"

import { JOIN_READ } from "../hooks/roadmap-queries"
import { type EditingHold, NO_EDITING_HOLD } from "./editing-hold-context"
import type {
  ScratchSyncController,
  ScratchSyncSnapshot,
} from "./scratch-sync-controller"
import { editingHoldReason } from "./scratch-sync-policy"

interface RefetchResult<T> {
  readonly isError: boolean
  readonly data?: T | undefined
}

export interface FreshRoadmapReads {
  readonly refetchList: (
    options?: RefetchOptions,
  ) => Promise<RefetchResult<Roadmap | null>>
  readonly refetchItems: (
    options?: RefetchOptions,
  ) => Promise<RefetchResult<RoadmapItem[]>>
}

export interface LifecycleSyncInput {
  readonly started: boolean
  readonly prevCanEdit: boolean | null
  readonly canEdit: boolean
  readonly needsFreshRead: boolean
  readonly listFetching: boolean
  readonly itemsFetching: boolean
  readonly readFailed: boolean
  readonly phase: ScratchSyncSnapshot["phase"] | undefined
}

type LifecycleSyncStep = "hydrate" | "access"

type LifecycleSyncDecision =
  | { readonly kind: "none" }
  | {
      readonly kind: "direct"
      readonly step: LifecycleSyncStep
      readonly markStarted: boolean
      readonly nextPrevCanEdit?: boolean
    }
  | {
      readonly kind: "fresh-read"
      readonly step: LifecycleSyncStep
      readonly nextPrevCanEdit?: boolean
    }

export async function readFreshRoadmap(
  refetchList: FreshRoadmapReads["refetchList"],
  refetchItems: FreshRoadmapReads["refetchItems"],
): Promise<{
  readonly roadmap: Roadmap
  readonly items: readonly RoadmapItem[]
} | null> {
  const [listResult, itemsResult] = await Promise.all([
    refetchList(JOIN_READ),
    refetchItems(JOIN_READ),
  ])
  if (listResult.isError || itemsResult.isError) return null
  const freshRoadmap = listResult.data
  const freshItems = itemsResult.data
  if (!freshRoadmap || !freshItems) return null
  return { roadmap: freshRoadmap, items: freshItems }
}

export function syncWithController(
  controller: ScratchSyncController,
  roadmap: Roadmap,
  items: readonly RoadmapItem[],
  step: "hydrate" | "refresh" | "access",
): Promise<void> {
  if (
    step === "access" ||
    !roadmap.canEdit ||
    controller.getSnapshot().phase === "forbidden"
  ) {
    return controller.syncAccess(roadmap, items)
  }
  return step === "refresh"
    ? controller.refresh(roadmap, items)
    : controller.hydrate(roadmap, items)
}

export function deriveEditingHold(
  controller: ScratchSyncController | null,
  snapshot: ScratchSyncSnapshot | null,
  canEdit: boolean,
  needsFreshRead: boolean,
  readFailed: boolean,
): EditingHold {
  if (controller === null || snapshot === null || !canEdit) {
    return NO_EDITING_HOLD
  }
  if (needsFreshRead) {
    return { held: true, reason: readFailed ? "load-failed" : "loading" }
  }
  const reason = editingHoldReason(snapshot.phase, canEdit)
  return reason === null ? NO_EDITING_HOLD : { held: true, reason }
}

function nextInitialSync(input: LifecycleSyncInput): LifecycleSyncDecision {
  const { canEdit, needsFreshRead, listFetching, itemsFetching, readFailed } =
    input
  if (!canEdit) {
    if (listFetching) return { kind: "none" }
    return {
      kind: "direct",
      step: "access",
      markStarted: true,
      nextPrevCanEdit: false,
    }
  }
  if (needsFreshRead) {
    if (readFailed && !listFetching && !itemsFetching) {
      return { kind: "none" }
    }
    return { kind: "fresh-read", step: "hydrate", nextPrevCanEdit: true }
  }
  if (listFetching || itemsFetching || readFailed) {
    return { kind: "none" }
  }
  return {
    kind: "direct",
    step: "hydrate",
    markStarted: true,
    nextPrevCanEdit: true,
  }
}

/**
 * Pure lifecycle decision for `useScratchSyncHydration`: decides mount hydration,
 * cached-remount fresh-read gating (`S1`, `D8`), mid-session `canEdit` flips (`D14`),
 * and re-hydration after an external detach while edit access still holds.
 */
export function nextLifecycleSync(
  input: LifecycleSyncInput,
): LifecycleSyncDecision {
  if (!input.started) {
    return nextInitialSync(input)
  }

  if (input.prevCanEdit !== input.canEdit) {
    if (input.canEdit && input.needsFreshRead) {
      return {
        kind: "fresh-read",
        step: "access",
        nextPrevCanEdit: input.canEdit,
      }
    }
    return {
      kind: "direct",
      step: "access",
      markStarted: false,
      nextPrevCanEdit: input.canEdit,
    }
  }

  if (input.needsFreshRead && input.canEdit) {
    if (input.readFailed && !input.listFetching && !input.itemsFetching) {
      return { kind: "none" }
    }
    return { kind: "fresh-read", step: "access" }
  }

  // Re-hydrate after an external detach (such as a Tenant Admin self-unassigning while
  // retaining `roadmaps:edit-any`) once the fresh list/items reads settle.
  if (
    input.phase === "idle" &&
    input.canEdit &&
    !input.needsFreshRead &&
    !input.listFetching &&
    !input.itemsFetching &&
    !input.readFailed
  ) {
    return { kind: "direct", step: "hydrate", markStarted: false }
  }

  return { kind: "none" }
}
